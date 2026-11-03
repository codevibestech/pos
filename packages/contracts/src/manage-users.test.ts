import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptInvitationPath, apiPath, apiRoutes, createUserInvitationSchema, membersQuerySchema,
  patchMemberSchema, userActivitiesQuerySchema, validUserActivityRange, USER_ROLE_CATALOG, roleSchema } from "./index.ts";
const id = "01950611-1111-7111-8111-111111111111";
test("member identities and tenant/permission fields cannot be changed through membership patches", () => {
  const patch = { mutationId: id, baseVersion: 1, changes: { displayName: " Business name " } };
  assert.equal(patchMemberSchema.parse(patch).changes.displayName, "Business name");
  for (const changes of [{}, { phone: "+919000000001" }, { role: "owner" }, { permissions: [] }, { businessId: id }, { password: "secret" }])
    assert.equal(patchMemberSchema.safeParse({ ...patch, changes }).success, false);
  assert.equal(patchMemberSchema.safeParse({ ...patch, baseVersion: 0 }).success, false);
});
test("invitation validation preserves phone identity and uses the shared assignable role catalog", () => {
  for (const role of USER_ROLE_CATALOG) {
    assert.equal(roleSchema.safeParse(role.id).success, true);
    const parsed = createUserInvitationSchema.safeParse({ id, membershipId: id, mutationId: id, displayName: " Test ", phone: "+919000000001", role: role.id });
    assert.equal(parsed.success, role.assignable);
    if (parsed.success) assert.equal(parsed.data.email, null);
  }
  assert.equal(createUserInvitationSchema.safeParse({ id, membershipId: id, mutationId: id, displayName: "Test", phone: "9000000001", role: "staff" }).success, false);
});
test("list filters are bounded, explicit and portable across clients", () => {
  assert.equal(membersQuerySchema.parse({}).pageSize, 25);
  for (const bad of [{ page: 0 }, { pageSize: 101 }, { status: "deleted" }, { search: "x".repeat(101) }, { businessId: id }])
    assert.equal(membersQuerySchema.safeParse(bad).success, false);
  assert.equal(userActivitiesQuerySchema.safeParse({ from: "yesterday" }).success, false);
  assert.equal(validUserActivityRange({ from: "2026-11-01T00:00:00+05:30", to: "2026-10-31T18:00:00Z" }), false);
  assert.equal(validUserActivityRange({ from: "2026-11-01T00:00:00+05:30", to: "2026-11-02T00:00:00+05:30" }), true);
  assert.equal(apiPath(apiRoutes.manageUsers, "users"), "/businesses/current/users");
  assert.equal(acceptInvitationPath(id), `/account/user-invitations/${id}/accept`);
});
