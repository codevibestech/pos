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
    const manager = await createLegacyTestAccount(baseUrl, phone(), "manager test password");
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
      [uuidv7(), manager.userId, businessId],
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
    assert.equal((await pool.query("select id from payroll_staff")).rowCount, 0);
  },
);
