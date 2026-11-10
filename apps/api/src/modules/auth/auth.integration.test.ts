import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { createLegacyTestAccount } from "./test-accounts.ts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;

test(
  "password authentication and onboarding over HTTP with RLS enforced",
  { skip: !databaseUrl },
  async (t) => {
    process.env.DATABASE_URL = databaseUrl!;
    process.env.JWT_SECRET ??= "integration-test-secret-at-least-32-characters";
    process.env.NODE_ENV = "test";
    process.env.AUTH_METHOD = "password";
    const { createApp } = await import("../../app.ts");
    const { pool, closeDb } = await import("../../db/client.ts");
    const { env } = await import("../../env.ts");
    const server = createApp().listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await closeDb();
    });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    async function call(path: string, body?: unknown, accessToken?: string) {
      const response = await fetch(base + path, {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "content-type": "application/json",
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const data: any = response.status === 204 ? null : await response.json();
      return { status: response.status, data, headers: response.headers };
    }
    const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const password = "eight123";
    const deviceId = uuidv7();
    const businessId = uuidv7();
    const registration = {
      phone,
      password,
      code: "123456",
      business: { id: businessId, name: "Auth integration shop" },
      deviceId,
      platform: "android",
    };
    let account: any;
    let session: any;

    await t.test("actual application database role cannot bypass RLS", async () => {
      const result = await pool.query(
        "select rolsuper, rolbypassrls from pg_roles where rolname = current_user",
      );
      assert.equal(result.rows[0].rolsuper, false);
      assert.equal(result.rows[0].rolbypassrls, false);
      const { data } = await call("/auth/config");
      assert.deepEqual(data, { method: "password", registrationEnabled: true });
    });
    await t.test(
      "signup verifies a requested mock code and starts in the new owner business",
      async () => {
        assert.equal(
          (await call("/auth/register", { ...registration, password: "short" })).status,
          400,
        );
        assert.equal((await call("/auth/register", registration)).status, 401);
        assert.equal((await call("/auth/register/otp/request", { phone })).status, 202);
        assert.equal(
          (await call("/auth/register", { ...registration, code: "000000" })).status,
          401,
        );
        assert.equal(
          (await pool.query("select attempts from otp_challenges where phone=$1", [phone])).rows[0]
            .attempts,
          1,
        );
        assert.equal(
          (await pool.query("select id from users where phone=$1", [phone])).rowCount,
          0,
        );
        const result = await call("/auth/register", registration);
        assert.equal(result.status, 201);
        assert.equal(result.headers.get("cache-control"), "no-store");
        session = result.data;
        assert.ok(session.accessToken && session.refreshToken);
        assert.equal(session.businessId, businessId);
        assert.deepEqual(session.businesses, [{ ...registration.business, role: "owner" }]);
        assert.equal(session.deviceId, deviceId);
        assert.equal(session.counterCode, "C1");
        assert.ok(
          (await pool.query("select consumed_at from otp_challenges where phone=$1", [phone]))
            .rows[0].consumed_at,
        );
        assert.equal(
          (await call("/account/me", undefined, session.accessToken)).data.role,
          "owner",
        );
        assert.equal((await call("/auth/otp/request", { phone })).status, 403);
        assert.equal((await call("/auth/otp/verify", { phone, code: "000000" })).status, 403);
        const stored = await pool.query("select password_hash from users where phone=$1", [phone]);
        assert.match(stored.rows[0].password_hash, /^scrypt\$/);
        assert.ok(!JSON.stringify(result.data).includes("passwordHash"));
        assert.equal((await call("/auth/register/otp/request", { phone })).status, 202);
        assert.equal(
          (await call("/auth/register", { ...registration, password: "a different password" }))
            .status,
          409,
        );
        assert.equal(
          (await pool.query("select password_hash from users where phone=$1", [phone])).rows[0]
            .password_hash,
          stored.rows[0].password_hash,
        );
      },
    );
    await t.test(
      "signup failures roll back the user and signup codes cannot authenticate through OTP login",
      async () => {
        const otherPhone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
        assert.equal((await call("/auth/register/otp/request", { phone: otherPhone })).status, 202);
        env.AUTH_METHOD = "otp";
        try {
          assert.equal(
            (await call("/auth/otp/verify", { phone: otherPhone, code: "123456" })).status,
            401,
          );
        } finally {
          env.AUTH_METHOD = "password";
        }
        assert.equal(
          (await call("/auth/register", { ...registration, phone: otherPhone })).status,
          409,
        );
        assert.equal(
          (await pool.query("select id from users where phone=$1", [otherPhone])).rowCount,
          0,
        );
        const business = {
          id: uuidv7(),
          name: "Retry shop",
          stateCode: 29,
          gstin: "29ABCDE1234F1Z5",
        };
        const request = { phone: otherPhone, password, code: "123456", business };
        const retry = await call("/auth/register", request);
        assert.equal(retry.status, 201);
        assert.equal((await call("/auth/register", request)).status, 401);
        const profile = await call("/businesses/current", undefined, retry.data.accessToken);
        assert.equal(profile.data.business.stateCode, business.stateCode);
        assert.equal(profile.data.business.gstin, business.gstin);
      },
    );
    await t.test(
      "account token can read account context but cannot enter tenant APIs",
      async () => {
        account = await createLegacyTestAccount(
          base,
          `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
          password,
        );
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
      },
    );
    await t.test(
      "self account profile supports typed reads, concurrent replay, conflicts and privacy",
      async () => {
        const { createApiClient, ApiError } = await import("@pos/api-client");
        const profileClient = (token: string) =>
          createApiClient({
            baseUrl: base,
            tokens: {
              getAccessToken: async () => token,
              getRefreshToken: async () => null,
              saveTokens: async () => {},
              clearTokens: async () => {},
            },
          });
        const self = profileClient(account.accessToken);
        const other = profileClient(session.accessToken);
        const initial = await self.account.profile();
        assert.equal(initial.profile.email, null);
        assert.equal(initial.profile.version, 1);
        assert.equal(initial.profile.name, null);
        const mutationId = uuidv7();
        const update = {
          mutationId,
          baseVersion: 1,
          changes: { name: "  Profile Tester  ", email: "  profile@example.test  " },
        };
        const concurrent = await Promise.all([
          self.account.updateProfile(update),
          self.account.updateProfile(update),
        ]);
        assert.deepEqual(concurrent[0], concurrent[1]);
        assert.equal(concurrent[0]!.profile.version, 2);
        assert.equal(concurrent[0]!.profile.name, "Profile Tester");
        assert.equal(concurrent[0]!.profile.email, "profile@example.test");
        assert.equal(concurrent[0]!.profile.phone, initial.profile.phone);
        assert.deepEqual(await self.account.profile(), concurrent[0]);
        const status = (code: number) => (error: unknown) =>
          error instanceof ApiError && error.status === code;
        await assert.rejects(
          self.account.updateProfile({ ...update, changes: { name: "Different" } }),
          status(409),
        );
        await assert.rejects(
          self.account.updateProfile({ ...update, mutationId: uuidv7() }),
          status(409),
        );
        // Mutation IDs are scoped to the user even when two accounts choose the same UUID.
        const otherSaved = await other.account.updateProfile({
          mutationId,
          baseVersion: 1,
          changes: { name: "Other account" },
        });
        assert.equal(otherSaved.profile.name, "Other account");
        assert.equal((await self.account.profile()).profile.name, "Profile Tester");

        const races = await Promise.allSettled([
          self.account.updateProfile({
            mutationId: uuidv7(),
            baseVersion: 2,
            changes: { name: "First candidate" },
          }),
          self.account.updateProfile({
            mutationId: uuidv7(),
            baseVersion: 2,
            changes: { name: "Second candidate" },
          }),
        ]);
        assert.equal(races.filter((result) => result.status === "fulfilled").length, 1);
        assert.equal(races.filter((result) => result.status === "rejected").length, 1);
        const cleared = await self.account.updateProfile({
          mutationId: uuidv7(),
          baseVersion: 3,
          changes: { email: null },
        });
        assert.equal(cleared.profile.email, null);
        assert.equal(cleared.profile.version, 4);
        assert.deepEqual(await self.account.updateProfile(update), concurrent[0]);
        assert.equal((await self.account.profile()).profile.version, 4);

        for (const body of [
          { mutationId: uuidv7(), baseVersion: 4, changes: { phone: "+919999999999" } },
          { mutationId: uuidv7(), baseVersion: 4, changes: { password: "forbidden" } },
          { mutationId: uuidv7(), baseVersion: 4, changes: { email: "invalid" } },
          { mutationId: uuidv7(), baseVersion: 4, changes: { name: "  " } },
          { mutationId: uuidv7(), baseVersion: 4, changes: {} },
          {
            mutationId: uuidv7(),
            baseVersion: 4,
            changes: { name: "Spoof" },
            userId: otherSaved.profile.userId,
          },
        ]) {
          const response = await fetch(base + "/account/profile", {
            method: "PATCH",
            headers: {
              authorization: "Bearer " + account.accessToken,
              "content-type": "application/json",
            },
            body: JSON.stringify(body),
          });
          assert.equal(response.status, 400);
        }
        assert.equal((await call("/account/profile")).status, 401);
        const read = await call("/account/profile", undefined, account.accessToken);
        assert.equal(read.headers.get("cache-control"), "no-store");
        assert.deepEqual(Object.keys(read.data.profile).sort(), [
          "email",
          "name",
          "phone",
          "updatedAt",
          "userId",
          "version",
        ]);
        assert.equal(
          (await call("/account/me", undefined, account.accessToken)).data.businessId,
          null,
        );
        assert.equal((await self.account.profile()).profile.version, 4);
        const spec = (await call("/openapi.json")).data;
        assert.ok(spec.paths["/account/profile"].get);
        assert.ok(spec.paths["/account/profile"].patch);
        // Business selection reads the same global profile and never publishes it to tenant sync.
        const isolated = await createLegacyTestAccount(
          base,
          `+91${randomInt(6_000_000_000, 9_999_999_999)}`,
          password,
        );
        const isolatedClient = profileClient(isolated.accessToken);
        const expected = await isolatedClient.account.updateProfile({
          mutationId: uuidv7(),
          baseVersion: 1,
          changes: { name: "Across businesses", email: "global@example.test" },
        });
        const firstBusiness = uuidv7(),
          secondBusiness = uuidv7();
        await isolatedClient.account.createBusiness({
          id: firstBusiness,
          name: "First profile business",
        });
        await isolatedClient.account.createBusiness({
          id: secondBusiness,
          name: "Second profile business",
        });
        const selected = await call("/auth/switch-business", {
          refreshToken: isolated.refreshToken,
          businessId: firstBusiness,
        });
        assert.equal(selected.status, 200);
        assert.deepEqual(
          await profileClient(selected.data.accessToken).account.profile(),
          expected,
        );
        const switched = await call("/auth/switch-business", {
          refreshToken: selected.data.refreshToken,
          businessId: secondBusiness,
        });
        assert.equal(switched.status, 200);
        const switchedClient = profileClient(switched.data.accessToken);
        assert.deepEqual(await switchedClient.account.profile(), expected);
        assert.ok(
          (await switchedClient.sync.pull()).changes.every(
            (change) => change.entity !== "account-profile",
          ),
        );
      },
    );
    await t.test(
      "wrong or unknown credentials give the same error and retain attempt counts",
      async () => {
        const wrong = await call("/auth/login", { phone, password: "wrong password" });
        const unknown = await call("/auth/login", {
          phone: "+910000000000",
          password: "wrong password",
        });
        assert.equal(wrong.status, 401);
        assert.equal(unknown.status, 401);
        assert.deepEqual(wrong.data, unknown.data);
        assert.ok(
          (await pool.query("select attempts from password_attempts where phone=$1", [phone]))
            .rows[0].attempts >= 3,
        );
      },
    );
    await t.test(
      "business creation without a state and selection complete onboarding under FORCE RLS",
      async () => {
        for (const stateCode of [0, 100, "29", null]) {
          assert.equal(
            (
              await call(
                "/account/businesses",
                { id: uuidv7(), name: "Invalid state", stateCode },
                account.accessToken,
              )
            ).status,
            400,
          );
        }
        const legacyBusinessId = uuidv7();
        const created = await call(
          "/account/businesses",
          { id: legacyBusinessId, name: "Legacy account's first shop" },
          account.accessToken,
        );
        assert.equal(created.status, 201);
        assert.equal(created.data.business.role, "owner");
        const selected = await call("/auth/switch-business", {
          refreshToken: account.refreshToken,
          businessId: legacyBusinessId,
        });
        assert.equal(selected.status, 200);
        assert.equal(selected.data.businessId, legacyBusinessId);
        const profile = await call("/businesses/current", undefined, session.accessToken);
        assert.equal(profile.status, 200);
        assert.equal(profile.data.business.stateCode, null);
        assert.equal(session.deviceId, deviceId);
        assert.equal(session.counterCode, "C1");
        assert.equal(session.businesses.length, 1);
        assert.equal((await call("/items", undefined, session.accessToken)).status, 200);
        const item = await call(
          "/items",
          { id: uuidv7(), name: "Test item", salePricePaise: 10000 },
          session.accessToken,
        );
        assert.equal(item.status, 201);
        const changes = await call("/sync/pull?since=0", undefined, session.accessToken);
        assert.equal(changes.status, 200);
        assert.equal(changes.data.changes.length, 2);
        assert.equal(changes.data.changes[0].entity, "business");
        assert.equal(changes.data.changes[0].op, "create");
        assert.equal(changes.data.changes[0].payload.stateCode, null);
        assert.equal(changes.data.changes[1].entity, "item");
      },
    );
    await t.test(
      "membership is checked for switching and access claims cannot be overridden",
      async () => {
        assert.equal(
          (
            await call("/auth/switch-business", {
              refreshToken: session.refreshToken,
              businessId: uuidv7(),
            })
          ).status,
          401,
        );
        // Denied switches do not consume the legitimate token.
        const refreshed = await call("/auth/refresh", { refreshToken: session.refreshToken });
        assert.equal(refreshed.status, 200);
        session = refreshed.data;
        const login = await call("/auth/login", { phone, password, deviceId });
        assert.equal(login.status, 200);
        assert.equal(login.data.businesses[0].id, businessId);
        assert.equal(login.data.counterCode, "C1");
      },
    );
    await t.test("refresh replay commits family revocation before returning 401", async () => {
      const old = session.refreshToken;
      const rotated = await call("/auth/refresh", { refreshToken: old });
      assert.equal(rotated.status, 200);
      assert.equal((await call("/auth/refresh", { refreshToken: old })).status, 401);
      assert.equal(
        (await call("/auth/refresh", { refreshToken: rotated.data.refreshToken })).status,
        401,
      );
      const rows = await pool.query(
        "select revoked_at from refresh_tokens where family_id=(select family_id from refresh_tokens where token_hash=$1)",
        [(await import("./tokens.ts")).hashRefreshToken(old)],
      );
      assert.ok(rows.rows.length >= 2 && rows.rows.every((row) => row.revoked_at));
    });
    await t.test("switching businesses preserves tenant and device isolation", async () => {
      const login = await call("/auth/login", { phone, password, deviceId });
      assert.equal(login.status, 200);
      // Deliberately sorts before the business created by signup.
      const secondId = `00000000-0000-7000-8000-${uuidv7().slice(-12)}`;
      assert.equal(
        (
          await call(
            "/account/businesses",
            { id: secondId, name: "Second test shop", stateCode: 27 },
            login.data.accessToken,
          )
        ).status,
        201,
      );
      const wrongDevice = await call("/auth/switch-business", {
        refreshToken: login.data.refreshToken,
        businessId: secondId,
        deviceId,
      });
      assert.equal(wrongDevice.status, 409);
      const selected = await call("/auth/switch-business", {
        refreshToken: login.data.refreshToken,
        businessId: secondId,
        deviceId: uuidv7(),
      });
      assert.equal(selected.status, 200);
      assert.equal(selected.data.counterCode, "C1");
      assert.equal(selected.data.businesses.length, 2);
      assert.deepEqual((await call("/items", undefined, selected.data.accessToken)).data.items, []);
      assert.equal((await call("/items", undefined, login.data.accessToken)).data.items.length, 1);
      const nextLogin = await call("/auth/login", { phone, password, deviceId });
      assert.equal(nextLogin.status, 200);
      assert.equal(nextLogin.data.businessId, businessId);
    });
    await t.test("concurrent refreshes cannot create two usable descendants", async () => {
      const login = await call("/auth/login", { phone, password, deviceId });
      assert.equal(login.status, 200);
      const results = await Promise.all([
        call("/auth/refresh", { refreshToken: login.data.refreshToken }),
        call("/auth/refresh", { refreshToken: login.data.refreshToken }),
      ]);
      assert.deepEqual(results.map((result) => result.status).sort(), [200, 401]);
      const winner = results.find((result) => result.status === 200)!;
      assert.equal(
        (await call("/auth/refresh", { refreshToken: winner.data.refreshToken })).status,
        401,
      );
    });
    await t.test("logout revokes a family and is idempotent", async () => {
      const login = await call("/auth/login", { phone, password, deviceId });
      assert.equal(login.status, 200);
      assert.equal(
        (await call("/auth/logout", { refreshToken: login.data.refreshToken })).status,
        204,
      );
      assert.equal(
        (await call("/auth/logout", { refreshToken: login.data.refreshToken })).status,
        204,
      );
      assert.equal(
        (await call("/auth/refresh", { refreshToken: login.data.refreshToken })).status,
        401,
      );
    });
    await t.test(
      "password budget survives rejected requests and resets after its window",
      async () => {
        const limited = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
        await pool.query("insert into password_attempts(phone,attempts) values($1,10)", [limited]);
        assert.equal((await call("/auth/login", { phone: limited, password })).status, 429);
        await pool.query(
          "update password_attempts set window_started_at=now()-interval '16 minutes' where phone=$1",
          [limited],
        );
        assert.equal((await call("/auth/login", { phone: limited, password })).status, 401);
        assert.equal(
          (await pool.query("select attempts from password_attempts where phone=$1", [limited]))
            .rows[0].attempts,
          1,
        );
      },
    );
    await t.test("development self-registration is rejected in production", async () => {
      env.NODE_ENV = "production";
      try {
        assert.equal((await call("/auth/config")).data.registrationEnabled, false);
        assert.equal((await call("/auth/register/otp/request", { phone })).status, 403);
        assert.equal((await call("/auth/register", registration)).status, 403);
      } finally {
        env.NODE_ENV = "test";
      }
    });
  },
);
