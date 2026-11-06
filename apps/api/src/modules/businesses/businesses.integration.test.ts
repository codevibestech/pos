import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";

import { businessProfileResponseSchema } from "@pos/contracts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test("business profiles over HTTP with real PostgreSQL and FORCE RLS", { skip: !databaseUrl }, async (t) => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  const { createApp } = await import("../../app.ts");
  const { pool, closeDb } = await import("../../db/client.ts");
  const { withTenant } = await import("../../db/tenant.ts");
  const { businesses } = await import("../../db/schema/businesses.ts");
  const { appliedMutations, syncCounters } = await import("../../db/schema/sync.ts");
  const { eq } = await import("drizzle-orm");
  const { signAccessToken, verifyAccessToken } = await import("../auth/tokens.ts");
  const { publishLegacyBusinessProfile } = await import("./businesses.service.ts");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); await closeDb(); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  async function call(path: string, token?: string, body?: unknown, method = body === undefined ? "GET" : "PATCH", extraHeaders = {}) {
    const response = await fetch(base + path, {
      method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}), ...extraHeaders },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data: any = await response.json();
    return { status: response.status, data, headers: response.headers };
  }
  async function register() {
    const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const result = await call("/auth/register", undefined, { phone, password: "business profile integration password" }, "POST");
    assert.equal(result.status, 201);
    const claims = await verifyAccessToken(result.data.accessToken);
    assert.ok(claims);
    return { ...result.data, userId: claims.sub, phone };
  }
  const account = await register();
  const secondOwner = await register();
  const a = uuidv7(); const b = uuidv7();
  for (const id of [a, b]) {
    const created = await call("/account/businesses", account.accessToken, { id, name: "Profile test business", stateCode: 29 }, "POST");
    assert.equal(created.status, 201);
    assert.deepEqual(Object.keys(created.data.business).sort(), ["id", "name", "role"]);
  }
  await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'owner')", [uuidv7(), secondOwner.userId, a]);
  const roleUsers = new Map<string, string>();
  const token = async (id: string, role: "owner" | "manager" | "staff" = "owner", user = account.userId) => {
    if (role !== "owner" && user === account.userId) {
      const key = `${id}:${role}`;
      if (!roleUsers.has(key)) {
        const member = await register();
        await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,$4)", [uuidv7(), member.userId, id, role]);
        roleUsers.set(key, member.userId);
      }
      user = roleUsers.get(key)!;
    }
    return signAccessToken({ sub: user, biz: id, role, did: null });
  };
  const ownerA = await token(a); const ownerB = await token(b);
  const current = async (auth = ownerA) => {
    const result = await call("/businesses/current", auth); assert.equal(result.status, 200);
    return businessProfileResponseSchema.parse(result.data).business;
  };
  const feed = async (auth = ownerA) => {
    const result = await call("/sync/pull?since=0", auth); assert.equal(result.status, 200);
    return result.data.changes as any[];
  };
  const patch = (changes: unknown, baseVersion: number, mutationId = uuidv7()) => ({ mutationId, baseVersion, changes });
  let originalRequest: ReturnType<typeof patch>;
  let originalResult: any;

  await t.test("role is non-superuser and business policies are forced", async () => {
    const role = (await pool.query("select rolsuper,rolbypassrls from pg_roles where rolname=current_user")).rows[0];
    assert.equal(role.rolsuper, false); assert.equal(role.rolbypassrls, false);
    const table = (await pool.query("select relrowsecurity,relforcerowsecurity from pg_class where oid='businesses'::regclass")).rows[0];
    assert.equal(table.relrowsecurity, true); assert.equal(table.relforcerowsecurity, true);
    // Postgres may leave an empty custom GUC after SET LOCAL resets on a pooled
    // connection. Existing policies then reject its UUID cast; both outcomes
    // fail closed and must never expose tenant rows.
    await pool.query("select count(*)::int n from businesses").then(
      (result) => assert.equal(result.rows[0].n, 0),
      (error: { code: string }) => assert.equal(error.code, "22P02"),
    );
  });
  await t.test("account-only sessions can read catalogs but cannot read or patch profiles", async () => {
    assert.equal((await call("/businesses/current")).status, 401);
    assert.equal((await call("/businesses/current", account.accessToken)).status, 403);
    assert.equal((await call("/businesses/current", account.accessToken, patch({ city: "Blocked" }, 1))).status, 403);
    assert.equal((await call("/businesses/catalogs")).status, 401);
    const catalogs = await call("/businesses/catalogs", account.accessToken);
    assert.equal(catalogs.status, 200); assert.equal(catalogs.data.version, 1);
    assert.equal(catalogs.data.industryTypes.length, 58);
    assert.equal((await call("/businesses/current", await token(a, "staff"))).status, 200);
    for (const role of ["manager", "staff"] as const) {
      assert.equal((await call("/businesses/current", await token(a, role), patch({ city: "Blocked" }, 1))).status, 403);
    }
    assert.equal((await feed()).length, 1);
  });
  await t.test("minimal creation stays compatible and publishes a full initial profile", async () => {
    const profile = await current();
    assert.equal(profile.id, a); assert.equal(profile.gstRegistered, null);
    assert.equal(profile.gstin, null); assert.equal(profile.version, 1);
    assert.equal(profile.updatedByUserId, account.userId);
    assert.deepEqual(profile.customFields, []); assert.deepEqual(profile.businessTypes, []);
    const rows = await feed();
    assert.equal(rows[0].entity, "business"); assert.equal(rows[0].op, "create");
    assert.deepEqual(rows[0].payload, profile); assert.equal(rows[0].seq, 1);
    assert.equal((await call("/businesses/current", ownerA)).headers.get("cache-control"), "no-store");
  });
  await t.test("owner patch normalizes, persists metadata and emits exactly one matching event", async () => {
    const changes = {
      name: "  Updated profile shop  ", phone: "+919000000001", email: "shop@example.test",
      billingAddress: "  Test address  ", stateCode: 29, city: "  Test City  ", pincode: "001234",
      gstRegistered: true, gstin: "29abcde1234f1z5", panNumber: "abcde1234f",
      businessTypes: ["retailer", "wholesaler"], industryType: "accounting-and-financial-services",
      registrationType: "private-limited-company", customFields: [{ id: uuidv7(), label: " Website ", value: "https://example.test" }],
    };
    originalRequest = patch(changes, 1);
    const result = await call("/businesses/current", ownerA, originalRequest);
    assert.equal(result.status, 200); originalResult = result.data;
    const profile = await current();
    assert.deepEqual(result.data.business, profile);
    assert.equal(profile.version, 2); assert.equal(profile.pincode, "001234");
    assert.equal(profile.name, "Updated profile shop"); assert.equal(profile.city, "Test City");
    assert.equal(profile.gstin, "29ABCDE1234F1Z5"); assert.equal(profile.panNumber, "ABCDE1234F");
    assert.equal(profile.customFields[0]?.label, "Website"); assert.equal(profile.updatedByUserId, account.userId);
    const stored = await withTenant(a, async (tx) => (await tx.select().from(businesses))[0]!);
    assert.equal(stored.email, changes.email); assert.deepEqual(stored.customFields, profile.customFields);
    assert.equal((await pool.query("select phone from users where id=$1", [account.userId])).rows[0].phone, account.phone);
    const rows = await feed(); assert.equal(rows.length, 2);
    assert.equal(rows[1].op, "update"); assert.equal(rows[1].version, 2);
    assert.deepEqual(rows[1].payload, profile);
  });
  await t.test("retry returns its original result after later edits; changed requests conflict", async () => {
    const countBefore = (await feed()).length;
    const reverse = { ...originalRequest, changes: Object.fromEntries(Object.entries(originalRequest.changes as object).reverse()) };
    assert.deepEqual((await call("/businesses/current", ownerA, reverse)).data, originalResult);
    assert.equal((await feed()).length, countBefore);
    assert.equal((await call("/businesses/current", ownerA, patch({ city: "Later City" }, 2))).status, 200);
    assert.deepEqual((await call("/businesses/current", ownerA, originalRequest)).data, originalResult);
    const denied = await call("/businesses/current", ownerA, { ...originalRequest, changes: { city: "Another request" } });
    assert.equal(denied.status, 409);
    assert.equal((await current()).city, "Later City"); assert.equal((await feed()).length, countBefore + 1);
    assert.equal((await call("/businesses/current", await token(a, "owner", secondOwner.userId), originalRequest)).status, 409);
  });
  await t.test("cross-business mutation UUID collision cannot replay data and rolls back", async () => {
    const result = await call("/businesses/current", ownerB, patch({ city: "Other tenant" }, 1, originalRequest.mutationId));
    assert.equal(result.status, 409); assert.ok(!JSON.stringify(result.data).includes("Updated profile shop"));
    assert.equal((await current(ownerB)).city, null); assert.equal((await current(ownerB)).version, 1);
    assert.equal((await feed(ownerB)).length, 1);
  });
  await t.test("tenant overrides are rejected or ignored and direct foreign rows remain hidden", async () => {
    assert.equal((await call(`/businesses/current?businessId=${b}`, ownerA)).status, 400);
    assert.equal((await call("/businesses/current", ownerA, undefined, "GET", { "x-business-id": b })).data.business.id, a);
    assert.equal((await call(`/businesses/${b}`, ownerA)).status, 404);
    assert.equal((await call("/businesses/current", ownerA, { ...patch({ city: "Intrusion" }, 3), businessId: b })).status, 400);
    assert.equal((await call("/businesses/current", ownerA, patch({ id: b }, 3))).status, 400);
    assert.deepEqual((await withTenant(a, (tx) => tx.select({ id: businesses.id }).from(businesses))).map((row) => row.id), [a]);
    assert.deepEqual(await withTenant(a, (tx) => tx.update(businesses).set({ city: "Intrusion" }).where(eq(businesses.id, b)).returning()), []);
    assert.equal((await current(ownerB)).city, null);
  });
  await t.test("concurrent stale writes allow one winner; identical concurrent retries write once", async () => {
    const before = await current(); const countBefore = (await feed()).length;
    const candidates = [patch({ city: "Concurrent A" }, before.version), patch({ city: "Concurrent B" }, before.version)];
    const results = await Promise.all(candidates.map((body) => call("/businesses/current", ownerA, body)));
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    assert.equal((await current()).version, before.version + 1); assert.equal((await feed()).length, countBefore + 1);
    const retry = patch({ city: "Concurrent retry" }, before.version + 1);
    const repeated = await Promise.all([call("/businesses/current", ownerA, retry), call("/businesses/current", ownerA, retry)]);
    assert.ok(repeated.every((result) => result.status === 200)); assert.deepEqual(repeated[0]!.data, repeated[1]!.data);
    assert.equal((await current()).version, before.version + 2); assert.equal((await feed()).length, countBefore + 2);
  });
  await t.test("invalid HTTP changes and inconsistent GST metadata have no effects", async () => {
    const before = await current(); const countBefore = (await feed()).length;
    for (const changes of [{}, { version: 999 }, { gstRegistered: false }, { gstin: null },
      { name: "  " }, { industryType: "unlisted" }, { pincode: 123456 }, { email: "wrong" }]) {
      assert.equal((await call("/businesses/current", ownerA, patch(changes, before.version))).status, 400);
    }
    assert.equal((await call("/businesses/current", ownerA, patch({ city: "Stale" }, 1))).status, 409);
    assert.deepEqual(await current(), before); assert.equal((await feed()).length, countBefore);
    const result = await call("/businesses/current", ownerA, patch({
      gstRegistered: false, gstin: null, email: null, panNumber: null, customFields: [], businessTypes: [],
    }, before.version));
    assert.equal(result.status, 200); assert.equal(result.data.business.gstin, null);
    assert.deepEqual(result.data.business.customFields, []); assert.equal(result.data.business.email, null);
    assert.equal((await call("/businesses/current", ownerA, patch({ gstRegistered: true }, result.data.business.version))).status, 400);
  });
  await t.test("a failed sync append rolls back profile and mutation reservation, allowing retry", async () => {
    const before = await current(); const countBefore = (await feed()).length;
    const body = patch({ city: "Atomic retry" }, before.version);
    const [counter] = await withTenant(a, (tx) => tx.delete(syncCounters).where(eq(syncCounters.businessId, a)).returning());
    assert.ok(counter);
    try {
      const result = await call("/businesses/current", ownerA, body);
      assert.equal(result.status, 500); assert.equal(result.data.error.code, "internal_error");
      assert.deepEqual(await current(), before); assert.equal((await feed()).length, countBefore);
      assert.deepEqual(await withTenant(a, (tx) => tx.select().from(appliedMutations).where(eq(appliedMutations.mutationId, body.mutationId))), []);
    } finally {
      await withTenant(a, (tx) => tx.insert(syncCounters).values(counter));
    }
    assert.equal((await call("/businesses/current", ownerA, body)).status, 200);
    assert.equal((await feed()).length, countBefore + 1);
  });
  await t.test("legacy metadata stays unknown; backfill is tenant scoped, repeatable, and supports wide versions", async () => {
    const legacy = uuidv7(); const legacyToken = await token(legacy);
    await withTenant(legacy, async (tx) => {
      await tx.insert(businesses).values({ id: legacy, name: "Legacy profile", stateCode: 29, gstin: "29abcde1234f1z5", version: 40_000 });
      await tx.delete(syncCounters).where(eq(syncCounters.businessId, legacy));
    });
    await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'owner')", [uuidv7(), account.userId, legacy]);
    const initial = await current(legacyToken); assert.equal(initial.gstRegistered, null);
    assert.equal(initial.updatedByUserId, null); assert.equal(initial.gstin, "29abcde1234f1z5");
    const results = await Promise.all([publishLegacyBusinessProfile(legacy), publishLegacyBusinessProfile(legacy)]);
    assert.deepEqual(results.map((result) => result.published).sort(), [false, true]);
    const rows = await feed(legacyToken); assert.equal(rows.length, 1);
    assert.equal(rows[0].version, 40_000); assert.deepEqual(rows[0].payload, initial);
    const updated = await call("/businesses/current", legacyToken, patch({ city: "Legacy City" }, 40_000));
    assert.equal(updated.status, 200); assert.equal(updated.data.business.version, 40_001);
    assert.equal(updated.data.business.gstRegistered, null);
    assert.equal((await publishLegacyBusinessProfile(legacy)).published, false);
    assert.equal((await feed(legacyToken)).at(-1).version, 40_001);
    await withTenant(legacy, (tx) => tx.update(businesses).set({ deletedAt: new Date() }).where(eq(businesses.id, legacy)));
    assert.equal((await call("/businesses/current", legacyToken)).status, 404);
    assert.equal((await call("/businesses/current", legacyToken, patch({ city: "Blocked" }, 40_001))).status, 404);
    assert.equal((await feed(ownerB)).length, 1);
  });
  await t.test("OpenAPI exposes the implemented request and response schemas", async () => {
    const result = await call("/openapi.json"); assert.equal(result.status, 200);
    const routes = result.data.paths;
    assert.ok(routes["/businesses/current"].get.responses["200"].content["application/json"].schema);
    const schema = routes["/businesses/current"].patch.requestBody.content["application/json"].schema;
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required.sort(), ["baseVersion", "changes", "mutationId"]);
    assert.equal(schema.properties.changes.additionalProperties, false);
    assert.ok(routes["/businesses/catalogs"].get);
  });
  await t.test("the portable client consumes real auth, profile, item and sync responses", async () => {
    const { createApiClient } = await import("@pos/api-client");
    const client = createApiClient({ baseUrl: base, tokens: {
      getAccessToken: async () => ownerB, getRefreshToken: async () => null,
      saveTokens: async () => {}, clearTokens: async () => {},
    } });
    assert.deepEqual(await client.health(), { ok: true });
    assert.equal((await client.auth.config()).method, "password");
    assert.equal((await client.account.me()).businessId, b);
    const profile = (await client.businesses.current()).business;
    const result = await client.businesses.patch({
      mutationId: uuidv7(), baseVersion: profile.version, changes: { city: "Portable client" },
    });
    assert.equal(result.business.city, "Portable client");
    const item = await client.items.create({ id: uuidv7(), name: "Client item" });
    assert.equal(item.item.unit, "PCS"); assert.equal(item.item.priceIsInclusive, 0);
    assert.equal((await client.items.list()).items.length, 1);
    const changes = await client.sync.pull();
    assert.equal(changes.changes.length, 3);
    assert.equal(typeof changes.changes[0]!.createdAt, "string");
  });
  await t.test("unknown state stays null through profile reads and unrelated patches until explicitly supplied", async () => {
    const id = uuidv7();
    assert.equal((await call("/account/businesses", account.accessToken, { id, name: "Unknown state business" }, "POST")).status, 201);
    const auth = await token(id);
    let profile = await current(auth);
    assert.equal(profile.stateCode, null);
    const metadata = await call("/businesses/current", auth, patch({ city: "Test City" }, profile.version));
    assert.equal(metadata.status, 200);
    profile = businessProfileResponseSchema.parse(metadata.data).business;
    assert.equal(profile.stateCode, null);
    const updated = await call("/businesses/current", auth, patch({ stateCode: 29 }, profile.version));
    assert.equal(updated.status, 200);
    assert.equal(updated.data.business.stateCode, 29);
    assert.equal((await current(auth)).stateCode, 29);
    const changes = await feed(auth);
    assert.equal(changes[0].payload.stateCode, null);
    assert.equal(changes[1].payload.stateCode, null);
    assert.equal(changes[2].payload.stateCode, 29);
  });

});
