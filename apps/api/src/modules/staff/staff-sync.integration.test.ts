import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { createApiClient, ApiError } from "@pos/api-client";
import { apiPath, apiRoutes, localCommandSchema, type LocalCommand } from "@pos/contracts";
import { createLegacyTestAccount } from "../auth/test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const indiaDate = (offsetDays = 0) => {
  const value = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(value);
};

test(
  "staff-v1 uploads keep offline enrollment, revalidate days and download owner staff records",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    process.env.JWT_SECRET ??= "staff-sync-tests-at-least-32-characters";
    const { createApp } = await import("../../app.ts");
    const { closeDb } = await import("../../db/client.ts");
    const { withTenant } = await import("../../db/tenant.ts");
    const { signAccessToken } = await import("../auth/tokens.ts");
    const { devices } = await import("../../db/schema/businesses.ts");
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
    const client = (token: string) =>
      createApiClient({
        baseUrl,
        tokens: {
          getAccessToken: async () => token,
          getRefreshToken: async () => null,
          saveTokens: async () => {},
          clearTokens: async () => {},
        },
      });
    const account = await createLegacyTestAccount(
      baseUrl,
      `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
      "staff sync synthetic password",
    );
    const businessId = uuidv7(),
      deviceId = uuidv7();
    await client(account.accessToken).account.createBusiness({
      id: businessId,
      name: "Staff sync synthetic business",
      stateCode: 29,
    });
    await withTenant(businessId, (tx) =>
      tx
        .insert(devices)
        .values({ id: deviceId, businessId, counterCode: "S1", platform: "windows" })
        .then(() => {}),
    );
    const ownerToken = await signAccessToken({
      sub: account.userId,
      biz: businessId,
      did: deviceId,
      role: "owner",
    });
    const owner = client(ownerToken);
    const command = (operation: LocalCommand["operation"], resourceId: string, payload: object) => {
      const mutationId = uuidv7();
      return localCommandSchema.parse({
        mutationId,
        operation,
        resourceId,
        payload: { ...payload, mutationId },
      });
    };
    const create = (enrolledOn: string, phone: string) => {
      const id = uuidv7();
      return command("staff.create", id, {
        id,
        name: "Synthetic offline staff",
        staffType: "Staff",
        phone,
        pay: { payout: "Daily", salaryPaise: 80000, cycleDay: 1, openingBalancePaise: 0 },
        enrolledOn,
      });
    };
    const day = (staffId: string, date: string, baseVersion: number, code = "P") =>
      command("staff.attendance", staffId, {
        date,
        baseVersion,
        code,
        checkIn: null,
        checkOut: null,
        overtimeMinutes: 0,
      });
    const phone = () => `9${randomInt(100_000_000, 999_999_999)}`;
    const staff = create(indiaDate(-3), phone());

    await t.test(
      "an offline-created staff member keeps its enrollment and earlier marks",
      async () => {
        const marked = day(staff.resourceId, indiaDate(-2), 0);
        const { results } = await owner.sync.push({ commands: [staff, marked] });
        assert.deepEqual(
          results.map((row) => row.status),
          ["accepted", "accepted"],
        );
        const saved = await owner.staff.get(staff.resourceId);
        assert.equal(saved.enrolledOn, indiaDate(-3));
        const month = indiaDate(-2).slice(0, 7);
        const entries = (await owner.staff.attendance(staff.resourceId, month)).entries;
        assert.equal(entries.find((row) => row.date === indiaDate(-2))?.version, 1);
      },
    );

    await t.test("the enrollment window and stale versions are enforced on upload", async () => {
      const old = await owner.sync.push({ commands: [create(indiaDate(-10), phone())] });
      assert.equal(old.results[0]?.status, "rejected");
      const future = await owner.sync.push({ commands: [create(indiaDate(1), phone())] });
      assert.equal(future.results[0]?.status, "rejected");
      // Another device already saved this day: the queued version-0 save is a conflict for owner review.
      const stale = await owner.sync.push({
        commands: [day(staff.resourceId, indiaDate(-2), 0, "A")],
      });
      assert.equal(stale.results[0]?.status, "conflict");
      // The REST Add Staff request still uses the server date and rejects enrolledOn.
      const web = await fetch(baseUrl + apiPath(apiRoutes.staff, "collection"), {
        method: "POST",
        headers: { authorization: "Bearer " + ownerToken, "content-type": "application/json" },
        body: JSON.stringify({
          id: uuidv7(),
          mutationId: uuidv7(),
          name: "Web staff",
          staffType: "Staff",
          phone: phone(),
          pay: { payout: "Monthly", salaryPaise: 100, cycleDay: 1, openingBalancePaise: 0 },
          enrolledOn: indiaDate(-1),
        }),
      });
      assert.equal(web.status, 400);
    });

    await t.test("staff-v1 downloads carry owner staff data and follow Staff events", async () => {
      const request = (cursor: string | null) => ({
        requestId: uuidv7(),
        cursor,
        formatVersion: 1 as const,
        includeStaff: true as const,
      });
      const legacy = await owner.sync.startDownload({
        requestId: uuidv7(),
        cursor: null,
        formatVersion: 1,
      });
      assert.ok(!legacy.datasets.includes("staff"));
      const bootstrap = await owner.sync.startDownload(request(null));
      assert.ok(bootstrap.includeStaff && bootstrap.datasets.includes("staff-attendance"));
      const rows = (await owner.sync.downloadPage(bootstrap.id, 0)).entries;
      const key = `${staff.resourceId}/${indiaDate(-2)}`;
      assert.ok(rows.some((row) => row.kind === "record" && row.record.recordId === key));
      assert.ok(
        rows.some(
          (row) =>
            row.kind === "record" &&
            row.record.entity === "staff-settings" &&
            row.record.recordId === businessId,
        ),
      );
      // A capability change cannot reuse a cursor captured without it.
      await assert.rejects(
        owner.sync.startDownload(request(legacy.id)),
        (error: unknown) => error instanceof ApiError && error.status === 410,
      );
      // A Web save emits an invalidation event, so the next incremental capture refreshes attendance only.
      await owner.staff.saveAttendance(staff.resourceId, indiaDate(), {
        mutationId: uuidv7(),
        baseVersion: 0,
        code: "P",
        checkIn: null,
        checkOut: null,
        overtimeMinutes: 0,
      });
      const next = await owner.sync.startDownload(request(bootstrap.id));
      assert.deepEqual(next.datasets, ["staff-attendance"]);
    });
  },
);
