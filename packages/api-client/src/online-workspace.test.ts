import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "./index.ts";
import { createOnlineWorkspaceClient, executeOnlineWorkspaceRequest } from "./online-workspace.ts";
import { userInvitationUrl, workspaceWebUrl, guardInvitationLinks } from "./workspace-links.ts";

const userId = "01900000-0000-7000-8000-000000000001";
test("named bridge rejects arbitrary modules, paths, methods and identity overrides before transport", async () => {
  let calls = 0;
  const api = createApiClient({
    baseUrl: "https://bridge.test",
    tokens: {
      getAccessToken: async () => null,
      getRefreshToken: async () => null,
      saveTokens: async () => {},
      clearTokens: async () => {},
    },
    fetch: async () => {
      calls++;
      throw new Error("Unexpected transport");
    },
  });
  const valid = {
    area: "account",
    operation: "profile",
    scope: { userId, businessId: null },
    args: [],
  };
  for (const input of [
    { ...valid, area: "auth" },
    { ...valid, operation: "constructor" },
    { ...valid, operation: "createBusiness" },
    { ...valid, url: "https://other.test" },
    { ...valid, scope: { ...valid.scope, role: "owner" } },
  ])
    await assert.rejects(executeOnlineWorkspaceRequest(api, input));
  assert.equal(calls, 0);
  const received: unknown[] = [];
  const client = createOnlineWorkspaceClient("staff", async (operation, args) => {
    received.push({ operation, args });
    return {};
  });
  await client.get(userId);
  assert.deepEqual(received, [{ operation: "get", args: [userId] }]);
});
test("public invitation links keep capability tokens in fragments and reject unsafe origins", () => {
  const link = new URL(userInvitationUrl("https://pos.test", userId, "private capability"));
  assert.equal(link.origin, "https://pos.test");
  assert.equal(link.search, "");
  assert.equal(new URLSearchParams(link.hash.slice(1)).get("token"), "private capability");
  for (const origin of [
    "",
    "file:///tmp/app",
    "https://user:secret@pos.test",
    "https://pos.test/?x=1",
  ])
    assert.throws(() => workspaceWebUrl(origin, "/store/test"));
  assert.throws(() => workspaceWebUrl("https://pos.test", "//other.test"));
});

test("missing invitation delivery configuration prevents both issue and renewal before transport", async () => {
  let writes = 0;
  const client = createOnlineWorkspaceClient("manageUsers", async () => {
    writes++;
    return {};
  });
  const invalid = guardInvitationLinks(client, (id, token) => userInvitationUrl("", id, token));
  const input = {
    id: userId,
    membershipId: userId,
    mutationId: userId,
    displayName: "Synthetic user",
    phone: "+919000000001",
    role: "staff" as const,
  };
  assert.throws(() => invalid.invite(input), /public Web origin/);
  assert.throws(
    () => invalid.resend(userId, { mutationId: userId, baseVersion: 1 }),
    /public Web origin/,
  );
  assert.equal(writes, 0);
  const valid = guardInvitationLinks(client, (id, token) =>
    userInvitationUrl("https://pos.test", id, token),
  );
  await valid.invite(input);
  assert.equal(writes, 1);
});
