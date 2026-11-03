import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomInt } from "node:crypto";
import { uuidv7 } from "uuidv7";
import { createApiClient } from "@pos/api-client";
import { memberResponseSchema, invitationDeliveryResponseSchema, userActivitiesResponseSchema, type Role } from "@pos/contracts";

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
const root = "/businesses/current";
test("Manage Users lifecycle, isolation, safe retries and online session revocation", { skip: !databaseUrl }, async t => {
  process.env.DATABASE_URL = databaseUrl!;
  process.env.JWT_SECRET ??= "manage-users-integration-secret-at-least-32";
  process.env.NODE_ENV = "test"; process.env.AUTH_METHOD = "password";
  const { createApp } = await import("../../app.ts");
  const { pool, closeDb } = await import("../../db/client.ts");
  const { withTenant } = await import("../../db/tenant.ts");
  const { signAccessToken, verifyAccessToken } = await import("../auth/tokens.ts");
  const server = createApp().listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await closeDb(); });
  const address = server.address(); assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  async function call(path: string, token?: string, body?: unknown, method = body === undefined ? "GET" : "POST") {
    const response = await fetch(base + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, data: await response.json() as any, headers: response.headers };
  }
  async function register() {
    const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const result = await call("/auth/register", undefined, { phone, name: "Synthetic user", password: "synthetic long password for tests" });
    assert.equal(result.status, 201);
    const claims = await verifyAccessToken(result.data.accessToken); assert.ok(claims);
    return { ...result.data, userId: claims.sub, phone };
  }
  const owner = await register(), colleague = await register(), outsider = await register();
  async function business() {
    const id = uuidv7(); const result = await call("/account/businesses", owner.accessToken, { id, name: "Synthetic Manage Users business", stateCode: 29 });
    assert.equal(result.status, 201); return id;
  }
  const a = await business(), b = await business();
  const token = (businessId: string, role: Role = "owner", userId = owner.userId, mv = 1) => signAccessToken({ biz: businessId, role, sub: userId, did: null, mv });
  const ownerA = await token(a), ownerB = await token(b);
  const client = createApiClient({ baseUrl: base, tokens: { getAccessToken: async () => ownerA, getRefreshToken: async () => null,
    saveTokens: async () => {}, clearTokens: async () => {} } });
  const inviteBody = (phone = colleague.phone, role: "partner" | "accountant" = "partner") => ({ id: uuidv7(), membershipId: uuidv7(), mutationId: uuidv7(), phone, displayName: "Business colleague", role });
  const transition = (baseVersion: number) => ({ mutationId: uuidv7(), baseVersion });
  const acceptPath = (id: string) => `/account/user-invitations/${id}/accept`;
  let first: ReturnType<typeof inviteBody>, invitation: any, member: any, acceptedResponse: any, acceptBody: any;
  let colleagueA: string, colleagueRefresh: string;
  const activities = async () => (await client.manageUsers.activities()).activities;

  await t.test("missing/account/nonmember credentials fail; strict queries and owner protection", async () => {
    assert.equal((await call(root + "/users")).status, 401);
    assert.equal((await call(root + "/users", owner.accessToken)).status, 403);
    assert.equal((await call(root + "/users", await token(a, "owner", outsider.userId))).status, 403);
    assert.equal((await call(root + "/users?businessId=" + b, ownerA)).status, 400);
    assert.equal((await call(root + "/users?page=0", ownerA)).status, 400);
    const list = await client.manageUsers.list(); assert.equal(list.totalCount, 1); assert.equal(list.members[0]!.role, "owner");
    const id = list.members[0]!.id;
    assert.equal((await call(root + `/users/${id}/revoke`, ownerA, transition(1))).status, 409);
    assert.equal((await call(root + `/users/${id}`, ownerA, { ...transition(1), changes: { role: "partner" } }, "PATCH")).status, 409);
    const roles = await client.manageUsers.roles(); assert.equal(roles.roles.find(r => r.id === "owner")!.assignable, false);
    assert.equal(roles.permissionEnforcement, "owner-only-user-management");
    assert.equal((await client.manageUsers.summary()).seats.enforced, false);
    assert.equal((await call(root + "/users", ownerA)).headers.get("cache-control"), "no-store");
  });
  await t.test("invites are strict, normalized, idempotent and scoped; no account is created", async () => {
    const bad = { ...inviteBody(), role: "owner" };
    assert.equal((await call(root + "/user-invitations", ownerA, bad)).status, 400);
    assert.equal((await call(root + "/user-invitations", ownerA, { ...inviteBody(), password: "forbidden" })).status, 400);
    first = inviteBody(); invitation = await client.manageUsers.invite(first);
    invitationDeliveryResponseSchema.parse(invitation);
    assert.equal(invitation.invitation.status, "pending"); assert.equal(invitation.delivery.mode, "manual");
    assert.deepEqual(await client.manageUsers.invite(first), invitation);
    assert.equal((await call(root + "/user-invitations", ownerA, { ...first, displayName: "Different request" })).status, 409);
    assert.equal((await call(root + "/user-invitations", ownerA, inviteBody())).status, 409);
    assert.equal((await client.manageUsers.list()).totalCount, 1);
    const list = await client.manageUsers.invitations(); assert.equal(list.totalCount, 1); assert.equal("delivery" in list, false);
    assert.equal(JSON.stringify(list).includes(invitation.delivery.token), false);
    assert.equal((await call(root + "/user-invitations", ownerB)).data.totalCount, 0);
    assert.equal((await call(root + `/user-invitations/${first.id}/resend`, ownerB, transition(1))).status, 404);
    assert.equal((await client.manageUsers.summary()).pendingInvitations, 1);
  });
  await t.test("wrong account, tampered token and forged path cannot accept", async () => {
    assert.equal((await call(acceptPath(first.id), undefined, { mutationId: uuidv7(), token: invitation.delivery.token })).status, 401);
    assert.equal((await call(acceptPath(first.id), outsider.accessToken, { mutationId: uuidv7(), token: invitation.delivery.token })).status, 403);
    assert.equal((await call(acceptPath(uuidv7()), colleague.accessToken, { mutationId: uuidv7(), token: invitation.delivery.token })).status, 404);
    const altered = invitation.delivery.token.slice(0, -1) + (invitation.delivery.token.endsWith("0") ? "1" : "0");
    assert.equal((await call(acceptPath(first.id), colleague.accessToken, { mutationId: uuidv7(), token: altered })).status, 404);
  });
  await t.test("resend rotates links, stale versions conflict and a matching account accepts", async () => {
    const resend = transition(1); const rotated = await client.manageUsers.resend(first.id, resend);
    assert.deepEqual(await client.manageUsers.resend(first.id, resend), rotated);
    assert.notEqual(rotated.delivery.token, invitation.delivery.token);
    assert.equal((await call(acceptPath(first.id), colleague.accessToken, { mutationId: uuidv7(), token: invitation.delivery.token })).status, 409);
    assert.equal((await call(root + `/user-invitations/${first.id}/cancel`, ownerA, transition(1))).status, 409);
    acceptBody = { mutationId: uuidv7(), token: rotated.delivery.token };
    const accepted = await call(acceptPath(first.id), colleague.accessToken, acceptBody);
    assert.equal(accepted.status, 200, JSON.stringify(accepted.data)); acceptedResponse = accepted.data; member = accepted.data.member;
    assert.equal(member.id, first.membershipId); assert.equal(member.role, "partner"); assert.equal(member.version, 1);
    assert.equal(accepted.data.invitation.status, "accepted");
    assert.deepEqual((await call(acceptPath(first.id), colleague.accessToken, acceptBody)).data, acceptedResponse);
    assert.equal((await call(acceptPath(first.id), colleague.accessToken, { ...acceptBody, mutationId: uuidv7() })).status, 409);
    const switched = await call("/auth/switch-business", undefined, { refreshToken: colleague.refreshToken, businessId: a });
    assert.equal(switched.status, 200); colleagueA = switched.data.accessToken; colleagueRefresh = switched.data.refreshToken;
    assert.equal((await call(root + "/user-membership", colleagueA)).data.member.role, "partner");
  });
  await t.test("every non-owner is denied management; current DB role overrides stale/forged role claims", async () => {
    for (const path of ["/users", "/user-roles", "/user-invitations", "/user-management-summary", "/user-activities", "/user-activities/stats"])
      assert.equal((await call(root + path, colleagueA)).status, 403, path);
    assert.equal((await call(root + "/user-invitations", colleagueA, inviteBody(outsider.phone))).status, 403);
    assert.equal((await call(root + `/users/${member.id}/revoke`, colleagueA, transition(1))).status, 403);
    assert.equal((await call(root + "/users", await token(a, "owner", colleague.userId))).status, 403);
  });
  await t.test("business-local profile and role edits preserve global identity and other businesses", async () => {
    const second = await client.manageUsers.invite(inviteBody(outsider.phone, "accountant"));
    assert.equal(second.invitation.role, "accountant");
    // CA uses the same lifecycle, without pretend report delivery or plan entitlements.
    const other = await call(root + "/user-invitations", ownerB, inviteBody(colleague.phone, "accountant")); assert.equal(other.status, 201);
    assert.equal((await call(acceptPath(other.data.invitation.id), colleagueA, { mutationId: uuidv7(), token: other.data.delivery.token })).status, 200);
    const patch = { ...transition(1), changes: { role: "stock_manager" as const, displayName: "Business-specific name", email: "ca@example.test" } };
    const changed = await client.manageUsers.patch(member.id, patch); memberResponseSchema.parse(changed); member = changed.member;
    assert.equal(member.version, 2); assert.equal(member.role, "stock_manager");
    assert.deepEqual(await client.manageUsers.patch(member.id, patch), changed);
    assert.equal((await call(root + "/user-membership", colleagueA)).data.member.role, "stock_manager");
    assert.equal((await pool.query("select name from users where id=$1", [colleague.userId])).rows[0].name, "Synthetic user");
    const inB = (await call(root + "/users?search=" + encodeURIComponent(colleague.phone), ownerB)).data.members[0];
    assert.equal(inB.role, "accountant"); assert.equal(inB.displayName, "Business colleague");
    assert.equal((await call(root + `/users/${member.id}`, ownerB)).status, 404);
    assert.equal((await call(root + `/users/${member.id}`, ownerA, { ...transition(1), changes: { role: "partner" } }, "PATCH")).status, 409);
    assert.equal((await call(root + `/users/${member.id}`, ownerA, { ...transition(2), changes: { phone: outsider.phone } }, "PATCH")).status, 400);
  });
  await t.test("concurrent edits have one winner and retries emit no extra events", async () => {
    const before = (await activities()).length;
    const requests = ["First concurrent", "Second concurrent"].map(displayName => ({ ...transition(member.version), changes: { displayName } }));
    const responses = await Promise.all(requests.map(body => call(root + `/users/${member.id}`, ownerA, body, "PATCH")));
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    member = responses.find(r => r.status === 200)!.data.member;
    assert.equal((await activities()).length, before + 1);
    const winner = responses.findIndex(r => r.status === 200);
    assert.equal((await call(root + `/users/${member.id}`, ownerA, requests[winner], "PATCH")).status, 200);
    assert.equal((await activities()).length, before + 1);
  });
  await t.test("search/filter/sort/pagination and literal wildcard searches", async () => {
    assert.equal((await client.manageUsers.list({ search: colleague.phone })).totalCount, 1);
    assert.equal((await client.manageUsers.list({ search: "%" })).totalCount, 0);
    assert.equal((await client.manageUsers.list({ role: "stock_manager" })).totalCount, 1);
    const p1 = await client.manageUsers.list({ pageSize: 1, page: 1 }); const p2 = await client.manageUsers.list({ pageSize: 1, page: 2 });
    assert.equal(p1.totalCount, 2); assert.notEqual(p1.members[0]!.id, p2.members[0]!.id);
    const asc = await client.manageUsers.list({ sortOrder: "asc" }), desc = await client.manageUsers.list({ sortOrder: "desc" });
    assert.deepEqual(desc.members.map(m => m.id), asc.members.map(m => m.id).reverse());
  });
  await t.test("revocation blocks old access/refresh immediately while account and other businesses survive", async () => {
    const revoke = transition(member.version); const removed = await client.manageUsers.revoke(member.id, revoke);
    member = removed.member; assert.equal(member.status, "revoked");
    assert.deepEqual(await client.manageUsers.revoke(member.id, revoke), removed);
    for (const path of [root + "/user-membership", "/items", "/sync/pull", root + "/invoice-settings"])
      assert.equal((await call(path, colleagueA)).status, 403, path);
    assert.equal((await call("/auth/refresh", undefined, { refreshToken: colleagueRefresh })).status, 401);
    assert.equal((await call("/account/me", colleagueA)).status, 200);
    assert.equal((await call(root + "/user-membership", await token(b, "accountant", colleague.userId))).status, 200);
    assert.equal((await client.manageUsers.list()).totalCount, 1);
    assert.equal((await client.manageUsers.list({ status: "revoked" })).totalCount, 1);
    assert.equal((await call(acceptPath(first.id), colleague.accessToken, acceptBody)).status, 403);
  });
  await t.test("re-add requires invitation, preserves membership ID/history, and cannot resurrect old sessions", async () => {
    const next = await client.manageUsers.invite(inviteBody());
    const accepted = await call(acceptPath(next.invitation.id), colleague.accessToken, { mutationId: uuidv7(), token: next.delivery.token });
    assert.equal(accepted.status, 200); assert.equal(accepted.data.member.id, member.id);
    assert.equal(accepted.data.member.version, member.version + 1); member = accepted.data.member;
    assert.equal((await call("/items", colleagueA)).status, 403);
    // Even a refresh created during an in-flight revocation cannot survive the epoch change.
    const { hashRefreshToken } = await import("../auth/tokens.ts");
    const raw = "synthetic-racing-refresh-token-at-least-20-chars";
    await pool.query("insert into refresh_tokens(id,family_id,user_id,business_id,token_hash,expires_at,membership_session_version) values($1,$2,$3,$4,$5,now()+interval '1 day',1)",
      [uuidv7(), uuidv7(), colleague.userId, a, hashRefreshToken(raw)]);
    assert.equal((await call("/auth/refresh", undefined, { refreshToken: raw })).status, 401);
    const login = await call("/auth/login", undefined, { phone: colleague.phone, password: "synthetic long password for tests" });
    assert.equal(login.status, 200);
    const nextSession = await call("/auth/switch-business", undefined, { refreshToken: login.data.refreshToken, businessId: a });
    assert.equal(nextSession.status, 200); assert.equal((await call("/items", nextSession.data.accessToken)).status, 200);
  });
  await t.test("cancellation, expiry, renewal and concurrent duplicate invites are enforced", async () => {
    const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const results = await Promise.all([inviteBody(phone), inviteBody(phone)].map(body => call(root + "/user-invitations", ownerA, body)));
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    const original = results.find(r => r.status === 201)!.data;
    const cancel = transition(1); const cancelled = await client.manageUsers.cancel(original.invitation.id, cancel);
    assert.equal(cancelled.invitation.status, "cancelled"); assert.deepEqual(await client.manageUsers.cancel(original.invitation.id, cancel), cancelled);
    assert.equal((await call(root + `/user-invitations/${original.invitation.id}/resend`, ownerA, transition(2))).status, 409);
    const expired = await client.manageUsers.invite(inviteBody(phone));
    // Explicit test fixture update, never on shared production.
    await withTenant(a, async tx => { const { sql } = await import("drizzle-orm"); await tx.execute(sql`update user_invitations set expires_at=now()-interval '1 minute' where business_id=${a} and id=${expired.invitation.id}`); });
    assert.equal((await client.manageUsers.invitations({ status: "expired" })).invitations.some(i => i.id === expired.invitation.id), true);
    const renewed = await client.manageUsers.resend(expired.invitation.id, transition(1)); assert.equal(renewed.invitation.status, "pending");
  });
  await t.test("audit filters/counts agree, historical snapshots survive, and rows are append-only", async () => {
    const feed = await client.manageUsers.activities({ pageSize: 100 }); userActivitiesResponseSchema.parse(feed);
    assert.ok(feed.activities.length >= 10);
    const events = await client.manageUsers.activities({ actorUserId: owner.userId, action: "member.revoked", pageSize: 100 });
    assert.equal(events.totalCount, 1); assert.equal(events.activities[0]!.role, "stock_manager");
    assert.equal((await client.manageUsers.activityStats({ actorUserId: owner.userId, action: "member.revoked" })).totalCount, events.totalCount);
    assert.equal((await client.manageUsers.activities({ from: "2100-01-01T00:00:00Z" })).totalCount, 0);
    assert.equal((await call(root + "/user-activities?from=2026-02-01T00:00:00Z&to=2026-01-01T00:00:00Z", ownerA)).status, 400);
    const e = feed.activities[0]!;
    await assert.rejects(withTenant(a, async tx => { const { sql } = await import("drizzle-orm"); await tx.execute(sql`update user_activities set target_name='tampered' where id=${e.id}`); }), /append-only/);
    await assert.rejects(withTenant(a, async tx => { const { sql } = await import("drizzle-orm"); await tx.execute(sql`delete from user_activities where id=${e.id}`); }), /append-only/);
    assert.equal((await call(root + "/user-activities", ownerB)).data.activities.some((row: any) => row.businessId === a), false);
  });
  await t.test("new invitees enroll with their own credentials before acceptance", async () => {
    const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`;
    const invited = await client.manageUsers.invite(inviteBody(phone));
    assert.equal((await pool.query("select id from users where phone=$1", [phone])).rows.length, 0);
    const signup = await call("/auth/register", undefined, { phone, password: "new invitee owns this password", name: "New invitee" });
    assert.equal(signup.status, 201);
    const accepted = await call(acceptPath(invited.invitation.id), signup.data.accessToken, { mutationId: uuidv7(), token: invited.delivery.token });
    assert.equal(accepted.status, 200); assert.equal(accepted.data.member.phone, phone);
    assert.equal((await call("/auth/login", undefined, { phone, password: "new invitee owns this password" })).status, 200);
  });
  await t.test("mutation reuse is actor/operation/tenant bound and failures do not reserve IDs", async () => {
    await pool.query("insert into memberships(id,user_id,business_id,role) values($1,$2,$3,'owner')", [uuidv7(), outsider.userId, a]);
    const otherOwner = await token(a, "owner", outsider.userId);
    assert.equal((await call(root + "/user-invitations", otherOwner, first)).status, 409);
    const cross = { ...inviteBody(`+91${randomInt(6_000_000_000, 9_999_999_999)}`), mutationId: first.mutationId };
    assert.equal((await call(root + "/user-invitations", ownerB, cross)).status, 409);
    assert.equal((await call(root + `/users/${member.id}/revoke`, ownerA, { mutationId: first.mutationId, baseVersion: member.version })).status, 409);
  });
  await t.test("sync failure rolls back invitation, audit and replay; retry then commits once", async () => {
    const { sql } = await import("drizzle-orm");
    const body = inviteBody(`+91${randomInt(6_000_000_000, 9_999_999_999)}`);
    const saved = await withTenant(a, tx => tx.execute(sql`delete from sync_counters where business_id=${a} returning seq`));
    assert.equal(saved.rows.length, 1);
    try {
      assert.equal((await call(root + "/user-invitations", ownerA, body)).status, 500);
      const checks = await withTenant(a, tx => tx.execute(sql`select
        (select count(*) from user_invitations where id=${body.id})::int invitations,
        (select count(*) from user_activities where id=${body.mutationId})::int events,
        (select count(*) from applied_mutations where mutation_id=${body.mutationId})::int mutations`));
      assert.deepEqual(checks.rows[0], { invitations: 0, events: 0, mutations: 0 });
    } finally {
      await withTenant(a, tx => tx.execute(sql`insert into sync_counters(business_id,seq) values(${a},${saved.rows[0]!.seq})`));
    }
    assert.equal((await call(root + "/user-invitations", ownerA, body)).status, 201);
  });
  await t.test("deleted businesses cannot read management data or replay old invitations", async () => {
    const id = await business(); const auth = await token(id);
    const body = inviteBody(`+91${randomInt(6_000_000_000, 9_999_999_999)}`);
    assert.equal((await call(root + "/user-invitations", auth, body)).status, 201);
    await withTenant(id, async tx => { const { sql } = await import("drizzle-orm"); await tx.execute(sql`update businesses set deleted_at=now() where id=${id}`); });
    for (const path of ["/users", "/user-membership", "/user-roles", "/user-invitations", "/user-management-summary", "/user-activities", "/user-activities/stats"])
      assert.equal((await call(root + path, auth)).status, 404);
    assert.equal((await call(root + "/user-invitations", auth, body)).status, 404);
  });
  await t.test("OpenAPI exposes all fourteen operations with shared strict mutation bodies", async () => {
    const spec = (await call("/openapi.json")).data;
    const expected = [
      ["/users", "get"], ["/users/{id}", "get"], ["/users/{id}", "patch"], ["/users/{id}/revoke", "post"],
      ["/user-membership", "get"], ["/user-roles", "get"], ["/user-management-summary", "get"],
      ["/user-invitations", "get"], ["/user-invitations", "post"], ["/user-invitations/{id}/resend", "post"],
      ["/user-invitations/{id}/cancel", "post"], ["/user-activities", "get"], ["/user-activities/stats", "get"],
    ];
    for (const [path, method] of expected) assert.ok(spec.paths[root + path][method!]);
    assert.ok(spec.paths["/account/user-invitations/{id}/accept"].post);
    const schema = spec.paths[root + "/user-invitations"].post.requestBody.content["application/json"].schema;
    assert.equal(schema.additionalProperties, false);
    assert.equal(schema.properties.role.enum.includes("owner"), false);
  });
  await t.test("new tables enforce RLS and all persisted/sync responses exclude bearer secrets", async () => {
    for (const name of ["user_invitations", "user_activities"]) {
      const policy = (await pool.query("select relrowsecurity,relforcerowsecurity from pg_class where oid=$1::regclass", [name])).rows[0];
      assert.equal(policy.relrowsecurity, true); assert.equal(policy.relforcerowsecurity, true);
      const { sql } = await import("drizzle-orm");
      const rows = await withTenant(b, tx => tx.execute(name === "user_invitations" ? sql`select id from user_invitations where business_id=${a}` : sql`select id from user_activities where business_id=${a}`));
      assert.equal(rows.rows.length, 0);
    }
    const sync = (await call("/sync/pull?since=0", ownerA)).data.changes;
    for (const entry of sync.filter((e: any) => ["member", "user-invitation", "user-activity"].includes(e.entity))) {
      assert.deepEqual(Object.keys(entry.payload).sort(), entry.entity === "user-activity" ? ["id"] : ["id", "version"]);
    }
    const persisted = await withTenant(a, async tx => { const { sql } = await import("drizzle-orm"); return tx.execute(sql`select result from applied_mutations where business_id=${a}`); });
    assert.equal(JSON.stringify(persisted.rows).includes(invitation.delivery.token), false);
  });
});
