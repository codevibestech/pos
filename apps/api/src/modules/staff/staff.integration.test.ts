import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { createApiClient, ApiError } from "@pos/api-client";
import { uuidv7 } from "uuidv7";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const apiError = (status: number) => (error: unknown) =>
  error instanceof ApiError && error.status === status;

test(
  "staff enrollment, attendance and settings persist with retry and tenant protection",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    const { createApp } = await import("../../app.ts");
    const { closeDb, pool } = await import("../../db/client.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await closeDb();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const client = (accessToken: string) =>
      createApiClient({
        baseUrl,
        tokens: {
          getAccessToken: async () => accessToken,
          getRefreshToken: async () => null,
          saveTokens: async () => {},
          clearTokens: async () => {},
        },
      });
    const phone = () => `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const root = await createLegacyTestAccount(baseUrl, phone(), "staff test password");
    const managerPhone = phone();
    const manager = await createLegacyTestAccount(baseUrl, managerPhone, "manager test password");
    const managerMembershipId = uuidv7();
    const businessId = uuidv7();
    const otherId = uuidv7();
    for (const id of [businessId, otherId]) {
      await client(root.accessToken).account.createBusiness({
        id,
        name: "Staff integration business",
        stateCode: 29,
      });
    }
    await pool.query(
      "insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'manager')",
      [managerMembershipId, manager.userId, businessId],
    );
    const ownerToken = await signAccessToken({
      sub: root.userId,
      biz: businessId,
      role: "owner",
      did: null,
    });
    const owner = client(ownerToken).staff;
    const other = client(
      await signAccessToken({ sub: root.userId, biz: otherId, role: "owner", did: null }),
    ).staff;
    const managerClient = client(
      await signAccessToken({ sub: manager.userId, biz: businessId, role: "manager", did: null }),
    ).staff;
    assert.equal((await fetch(baseUrl + "/staff")).status, 401);
    await assert.rejects(() => managerClient.list(), apiError(403));

    const input = {
      id: uuidv7(),
      mutationId: uuidv7(),
      phone: phone(),
      name: "Staff 100% test",
      staffType: "Staff",
      pay: { salaryPaise: 900000, payout: "Monthly", cycleDay: 1, openingBalancePaise: 0 },
    } as const;
    const [staff, replay] = await Promise.all([owner.create(input), owner.create(input)]);
    assert.deepEqual(staff, replay);
    assert.equal(staff.status, "active");
    assert.deepEqual((await owner.list({ q: "%" })).staff, [staff]);
    assert.equal((await owner.list({ q: "_" })).staff.length, 0);
    await assert.rejects(() => other.get(staff.id), apiError(404));
    await assert.rejects(
      () => owner.create({ ...input, id: uuidv7(), mutationId: uuidv7() }),
      apiError(409),
    );

    const date = staff.enrolledOn;
    const month = date.slice(0, 7);
    const present = {
      mutationId: uuidv7(),
      baseVersion: 0,
      code: "P",
      checkIn: "09:00",
      checkOut: "18:00",
      overtimeMinutes: 0,
    } as const;
    assert.equal((await owner.daily({ date })).rows[0]?.attendance, null);
    await assert.rejects(
      () => owner.saveAttendance(staff.id, "9999-01-01", present),
      apiError(400),
    );
    const day = await owner.saveAttendance(staff.id, date, present);
    assert.deepEqual(await owner.saveAttendance(staff.id, date, present), day);
    assert.equal((await owner.daily({ date })).totals.P, 1);
    assert.deepEqual((await owner.attendance(staff.id, month)).entries, [day]);
    assert.equal((await other.daily({ date })).rows.length, 0);
    const cleared = await owner.saveAttendance(staff.id, date, {
      mutationId: uuidv7(),
      baseVersion: day.version,
      code: null,
      checkIn: null,
      checkOut: null,
      overtimeMinutes: 0,
    });
    assert.equal((await owner.daily({ date })).totals.P, 0);
    const inactive = await owner.update(staff.id, {
      mutationId: uuidv7(),
      baseVersion: staff.version,
      changes: { status: "inactive" },
    });
    assert.equal(inactive.inactiveOn, date);
    assert.deepEqual((await owner.attendance(staff.id, month)).entries, [cleared]);
    await assert.rejects(
      () =>
        owner.saveAttendance(staff.id, date, {
          ...present,
          mutationId: uuidv7(),
          baseVersion: cleared.version,
        }),
      apiError(409),
    );
    const defaults = await owner.settings();
    assert.equal(defaults.version, 0);
    const settings = {
      mutationId: uuidv7(),
      baseVersion: 0,
      settings: { presentDefault: true, shiftMinutes: 420, weeklyOff: [6] },
    };
    assert.equal((await owner.saveSettings(settings)).version, 1);
    assert.deepEqual((await owner.settings()).settings, settings.settings);
    assert.equal((await other.settings()).version, 0);
    const manage = client(ownerToken).manageUsers;
    assert.equal((await owner.list({ q: managerPhone })).staff.length, 0);
    const { member: asStaff } = await manage.patch(managerMembershipId, {
      mutationId: uuidv7(),
      baseVersion: 1,
      changes: { role: "staff" },
    });
    const managed = (await owner.list({ q: managerPhone })).staff[0]!;
    assert.equal(managed.source, "manage_users");
    assert.equal(managed.pay, null);
    assert.equal(managed.status, "active");
    assert.equal((await other.list({ q: managerPhone })).staff.length, 0);
    await assert.rejects(() => managerClient.list(), apiError(403));
    await assert.rejects(
      () => owner.create({ ...input, id: uuidv7(), mutationId: uuidv7(), phone: managerPhone }),
      apiError(409),
    );
    await assert.rejects(
      () =>
        owner.update(managed.id, {
          mutationId: uuidv7(),
          baseVersion: managed.version,
          changes: { status: "inactive" },
        }),
      apiError(409),
    );

    const managedDay = await owner.saveAttendance(managed.id, managed.enrolledOn, {
      ...present,
      mutationId: uuidv7(),
    });
    const managedMonth = managed.enrolledOn.slice(0, 7);
    assert.equal((await owner.daily({ date: managed.enrolledOn, q: managerPhone })).totals.P, 1);
    const { member: demoted } = await manage.patch(asStaff.id, {
      mutationId: uuidv7(),
      baseVersion: asStaff.version,
      changes: { role: "manager" },
    });
    assert.equal((await owner.list({ q: managerPhone })).staff.length, 0);
    await assert.rejects(
      () =>
        owner.saveAttendance(managed.id, managed.enrolledOn, {
          ...present,
          mutationId: uuidv7(),
          baseVersion: managedDay.version,
        }),
      apiError(409),
    );
    assert.deepEqual((await owner.attendance(managed.id, managedMonth)).entries, [managedDay]);
    const { member: reactivated } = await manage.patch(demoted.id, {
      mutationId: uuidv7(),
      baseVersion: demoted.version,
      changes: { role: "staff" },
    });
    const restored = (await owner.list({ q: managerPhone })).staff[0]!;
    assert.equal(restored.id, managed.id);
    const configured = await owner.update(restored.id, {
      mutationId: uuidv7(),
      baseVersion: restored.version,
      changes: { pay: input.pay },
    });
    assert.equal(configured.source, "linked");
    await manage.revoke(reactivated.id, { mutationId: uuidv7(), baseVersion: reactivated.version });
    assert.deepEqual((await owner.list({ q: managerPhone })).staff, [configured]);

    const preexistingStaff = await createLegacyTestAccount(
      baseUrl,
      input.phone,
      "existing staff test password",
    );
    const invitation = await manage.invite({
      id: uuidv7(),
      membershipId: uuidv7(),
      mutationId: uuidv7(),
      phone: input.phone,
      role: "staff",
      displayName: "Manage Users name",
    });
    assert.equal((await owner.list({ q: input.phone })).staff.length, 0);
    await client(preexistingStaff.accessToken).manageUsers.accept(invitation.invitation.id, {
      mutationId: uuidv7(),
      token: invitation.delivery.token,
    });
    const linked = (await owner.list({ status: "all", q: input.phone })).staff;
    assert.equal(linked.length, 1);
    assert.equal(linked[0]?.id, staff.id);
    assert.equal(linked[0]?.source, "linked");
    assert.equal(linked[0]?.status, "active");
    assert.equal(linked[0]?.name, staff.name);
    assert.deepEqual(linked[0]?.pay, input.pay);
    assert.deepEqual((await owner.attendance(staff.id, month)).entries, [cleared]);
    const multiplier = { type: "hourly_multiplier", multiplier: 1.5 } as const;
    const attendanceOnlyPhone = phone();
    const attendanceOnly = await createLegacyTestAccount(
      baseUrl,
      attendanceOnlyPhone,
      "staff with no salary test password",
    );
    await pool.query(
      "insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'staff')",
      [uuidv7(), attendanceOnly.userId, businessId],
    );
    const unpaidStaff = (await owner.list({ q: attendanceOnlyPhone })).staff[0]!;
    await assert.rejects(
      () =>
        owner.saveAttendance(unpaidStaff.id, unpaidStaff.enrolledOn, {
          ...present,
          mutationId: uuidv7(),
          overtimeMinutes: 60,
          overtime: multiplier,
        }),
      apiError(409),
    );
    const custom = await owner.saveAttendance(unpaidStaff.id, unpaidStaff.enrolledOn, {
      ...present,
      mutationId: uuidv7(),
      overtimeMinutes: 45,
      overtime: { type: "hourly_custom", hourlyRatePaise: 5000 },
    });
    assert.deepEqual(custom.overtime, {
      type: "hourly_custom",
      hourlyRatePaise: 5000,
      amountPaise: 3750,
    });

    await owner.saveSettings({
      mutationId: uuidv7(),
      baseVersion: 1,
      settings: {
        ...settings.settings,
        shiftMinutes: 480,
      },
    });
    const durationOnly = await owner.saveAttendance(staff.id, date, {
      ...present,
      mutationId: uuidv7(),
      baseVersion: cleared.version,
      overtimeMinutes: 30,
    });
    assert.equal(durationOnly.overtime, null);
    const request = {
      ...present,
      mutationId: uuidv7(),
      baseVersion: durationOnly.version,
      overtimeMinutes: 60,
      overtime: multiplier,
    };
    const priced = await owner.saveAttendance(staff.id, date, request);
    assert.deepEqual(priced.overtime, {
      ...multiplier,
      amountPaise: 5625,
      hourlyRatePaise: 5625,
      salaryPaise: 900000,
      payout: "Monthly",
      shiftMinutes: 480,
    });
    await owner.saveSettings({ mutationId: uuidv7(), baseVersion: 2, settings: settings.settings });
    assert.deepEqual(await owner.saveAttendance(staff.id, date, request), priced);
    const timeCorrection = await owner.saveAttendance(staff.id, date, {
      ...present,
      mutationId: uuidv7(),
      baseVersion: priced.version,
      overtimeMinutes: 60,
      checkOut: "18:30",
    });
    assert.deepEqual(timeCorrection.overtime, priced.overtime);
    assert.deepEqual(
      (await owner.daily({ date, q: input.phone })).rows[0]?.attendance,
      timeCorrection,
    );
    await assert.rejects(
      () =>
        owner.saveAttendance(staff.id, date, {
          ...present,
          mutationId: uuidv7(),
          baseVersion: timeCorrection.version,
          overtimeMinutes: 90,
        }),
      apiError(409),
    );
    const fixed = await owner.saveAttendance(staff.id, date, {
      ...present,
      mutationId: uuidv7(),
      baseVersion: timeCorrection.version,
      overtime: { type: "fixed", fixedAmountPaise: 1500 },
    });
    assert.deepEqual(fixed.overtime, { type: "fixed", fixedAmountPaise: 1500, amountPaise: 1500 });
    const removedOvertime = await owner.saveAttendance(staff.id, date, {
      ...present,
      mutationId: uuidv7(),
      baseVersion: fixed.version,
      overtime: null,
    });
    assert.equal(removedOvertime.overtime, null);
    assert.deepEqual((await owner.attendance(staff.id, month)).entries, [removedOvertime]);
    assert.equal((await pool.query("select id from payroll_staff")).rowCount, 0);
  },
);
