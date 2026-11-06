import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test("password authentication and onboarding over HTTP with RLS enforced", { skip: !databaseUrl }, async (t) => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
  process.env.NODE_ENV = "test";
  process.env.AUTH_METHOD = "password";
  const { createApp } = await import("../../app.ts");
  const { pool, closeDb } = await import("../../db/client.ts");
  const { env } = await import("../../env.ts");
  const server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise<void>((resolve) => server.close(() => resolve())); await closeDb(); });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  async function call(path: string, body?: unknown, accessToken?: string) {
    const response = await fetch(base + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const data: any = response.status === 204 ? null : await response.json();
    return { status: response.status, data, headers: response.headers };
  }
  const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
  const password = "local development test password";
  const deviceId = uuidv7();
  let account: any;
  let session: any;
  let businessId: string;

  await t.test("actual application database role cannot bypass RLS", async () => {
    const result = await pool.query("select rolsuper, rolbypassrls from pg_roles where rolname = current_user");
    assert.equal(result.rows[0].rolsuper, false);
    assert.equal(result.rows[0].rolbypassrls, false);
    const { data } = await call("/auth/config");
    assert.deepEqual(data, { method: "password", registrationEnabled: true });
  });
  await t.test("signup issues account tokens; invalid input and OTP routes are rejected", async () => {
    assert.equal((await call("/auth/register", { phone, password: "short" })).status, 400);
    const result = await call("/auth/register", { phone, password, deviceId, platform: "android" });
    assert.equal(result.status, 201);
    assert.equal(result.headers.get("cache-control"), "no-store");
    account = result.data;
    assert.ok(account.accessToken && account.refreshToken);
    assert.equal(account.businessId, null);
    assert.deepEqual(account.businesses, []);
    assert.equal((await call("/auth/otp/request", { phone })).status, 403);
    assert.equal((await call("/auth/otp/verify", { phone, code: "000000" })).status, 403);
    const stored = await pool.query("select password_hash from users where phone=$1", [phone]);
    assert.match(stored.rows[0].password_hash, /^scrypt\$/);
    assert.ok(!JSON.stringify(result.data).includes("passwordHash"));
    assert.equal((await call("/auth/register", { phone, password: "a different password" })).status, 409);
    assert.equal((await pool.query("select password_hash from users where phone=$1", [phone])).rows[0].password_hash, stored.rows[0].password_hash);
  });
  await t.test("account token can read account context but cannot enter tenant APIs", async () => {
    const me = await call("/account/me", undefined, account.accessToken);
    assert.equal(me.status, 200);
    assert.equal(me.data.businessId, null);
    assert.equal(me.data.role, null);
    assert.equal((await call("/items", undefined, account.accessToken)).status, 403);
    assert.equal((await call("/sync/pull", undefined, account.accessToken)).status, 403);
    const rotated = await call("/auth/refresh", { refreshToken: account.refreshToken });
    assert.equal(rotated.status, 200);
    assert.equal(rotated.data.businessId, null);
    account = rotated.data;
  });
  await t.test("wrong or unknown credentials give the same error and retain attempt counts", async () => {
    const wrong = await call("/auth/login", { phone, password: "wrong password" });
    const unknown = await call("/auth/login", { phone: "+910000000000", password: "wrong password" });
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(wrong.data, unknown.data);
    assert.ok((await pool.query("select attempts from password_attempts where phone=$1", [phone])).rows[0].attempts >= 3);
  });
  await t.test("business creation without a state and selection complete onboarding under FORCE RLS", async () => {
    for (const stateCode of [0, 100, "29", null]) {
      assert.equal((await call("/account/businesses", { id: uuidv7(), name: "Invalid state", stateCode }, account.accessToken)).status, 400);
    }
    businessId = uuidv7();
    const created = await call("/account/businesses", { id: businessId, name: "Auth integration shop" }, account.accessToken);
    assert.equal(created.status, 201);
    assert.equal(created.data.business.role, "owner");
    const selected = await call("/auth/switch-business", { refreshToken: account.refreshToken, businessId });
    assert.equal(selected.status, 200);
    session = selected.data;
    assert.equal(session.businessId, businessId);
    const profile = await call("/businesses/current", undefined, session.accessToken);
    assert.equal(profile.status, 200);
    assert.equal(profile.data.business.stateCode, null);
    assert.equal(session.deviceId, deviceId);
    assert.equal(session.counterCode, "C1");
    assert.equal(session.businesses.length, 1);
    assert.equal((await call("/items", undefined, session.accessToken)).status, 200);
    const item = await call("/items", { id: uuidv7(), name: "Test item", salePricePaise: 10000 }, session.accessToken);
    assert.equal(item.status, 201);
    const changes = await call("/sync/pull?since=0", undefined, session.accessToken);
    assert.equal(changes.status, 200);
    assert.equal(changes.data.changes.length, 2);
    assert.equal(changes.data.changes[0].entity, "business");
    assert.equal(changes.data.changes[0].op, "create");
    assert.equal(changes.data.changes[0].payload.stateCode, null);
    assert.equal(changes.data.changes[1].entity, "item");
  });
  await t.test("membership is checked for switching and access claims cannot be overridden", async () => {
    assert.equal((await call("/auth/switch-business", { refreshToken: session.refreshToken, businessId: uuidv7() })).status, 401);
    // Denied switches do not consume the legitimate token.
    const refreshed = await call("/auth/refresh", { refreshToken: session.refreshToken });
    assert.equal(refreshed.status, 200);
    session = refreshed.data;
    const login = await call("/auth/login", { phone, password, deviceId });
    assert.equal(login.status, 200);
    assert.equal(login.data.businesses[0].id, businessId);
    assert.equal(login.data.counterCode, "C1");
  });
  await t.test("refresh replay commits family revocation before returning 401", async () => {
    const old = session.refreshToken;
    const rotated = await call("/auth/refresh", { refreshToken: old });
    assert.equal(rotated.status, 200);
    assert.equal((await call("/auth/refresh", { refreshToken: old })).status, 401);
    assert.equal((await call("/auth/refresh", { refreshToken: rotated.data.refreshToken })).status, 401);
    const rows = await pool.query("select revoked_at from refresh_tokens where family_id=(select family_id from refresh_tokens where token_hash=$1)", [(await import("./tokens.ts")).hashRefreshToken(old)]);
    assert.ok(rows.rows.length >= 2 && rows.rows.every((row) => row.revoked_at));
  });
  await t.test("switching businesses preserves tenant and device isolation", async () => {
    const login = await call("/auth/login", { phone, password, deviceId });
    assert.equal(login.status, 200);
    const secondId = uuidv7();
    assert.equal((await call("/account/businesses", { id: secondId, name: "Second test shop", stateCode: 27 }, login.data.accessToken)).status, 201);
    const wrongDevice = await call("/auth/switch-business", { refreshToken: login.data.refreshToken, businessId: secondId, deviceId });
    assert.equal(wrongDevice.status, 409);
    const selected = await call("/auth/switch-business", { refreshToken: login.data.refreshToken, businessId: secondId, deviceId: uuidv7() });
    assert.equal(selected.status, 200);
    assert.equal(selected.data.counterCode, "C1");
    assert.equal(selected.data.businesses.length, 2);
    assert.deepEqual((await call("/items", undefined, selected.data.accessToken)).data.items, []);
    assert.equal((await call("/items", undefined, login.data.accessToken)).data.items.length, 1);
  });
  await t.test("concurrent refreshes cannot create two usable descendants", async () => {
    const login = await call("/auth/login", { phone, password, deviceId });
    assert.equal(login.status, 200);
    const results = await Promise.all([call("/auth/refresh", { refreshToken: login.data.refreshToken }), call("/auth/refresh", { refreshToken: login.data.refreshToken })]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 401]);
    const winner = results.find((result) => result.status === 200)!;
    assert.equal((await call("/auth/refresh", { refreshToken: winner.data.refreshToken })).status, 401);
  });
  await t.test("logout revokes a family and is idempotent", async () => {
    const login = await call("/auth/login", { phone, password, deviceId });
    assert.equal(login.status, 200);
    assert.equal((await call("/auth/logout", { refreshToken: login.data.refreshToken })).status, 204);
    assert.equal((await call("/auth/logout", { refreshToken: login.data.refreshToken })).status, 204);
    assert.equal((await call("/auth/refresh", { refreshToken: login.data.refreshToken })).status, 401);
  });
  await t.test("password budget survives rejected requests and resets after its window", async () => {
    const limited = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    await pool.query("insert into password_attempts(phone,attempts) values($1,10)", [limited]);
    assert.equal((await call("/auth/login", { phone: limited, password })).status, 429);
    await pool.query("update password_attempts set window_started_at=now()-interval '16 minutes' where phone=$1", [limited]);
    assert.equal((await call("/auth/login", { phone: limited, password })).status, 401);
    assert.equal((await pool.query("select attempts from password_attempts where phone=$1", [limited])).rows[0].attempts, 1);
  });
  await t.test("development self-registration is rejected in production", async () => {
    env.NODE_ENV = "production";
    try {
      assert.equal((await call("/auth/config")).data.registrationEnabled, false);
      assert.equal((await call("/auth/register", { phone, password })).status, 403);
    } finally { env.NODE_ENV = "test"; }
  });
});
