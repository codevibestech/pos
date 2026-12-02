import assert from "node:assert/strict";
import { test } from "node:test";
import { createApiClient } from "./index.ts";
import { partyWorkspaceOperations, createPartyWorkspaceClient } from "./party-workspace.ts";

test("summary uses its own scoped path, validates responses and forwards through workspace adapters", async () => {
  const summary = {
    scope: "active-parties",
    asOfDate: "2026-11-30",
    totalParties: 5,
    toCollectPaise: 100000,
    toPayPaise: 500000,
    overdueReceivablePaise: 0,
    overduePayablePaise: 0,
  };
  const requests: string[] = [];
  const api = createApiClient({
    baseUrl: "https://example.test",
    tokens: {
      getAccessToken: async () => "token",
      getRefreshToken: async () => null,
      saveTokens: async () => {},
      clearTokens: async () => {},
    },
    fetch: async (input, init) => {
      requests.push(String(input));
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer token");
      return Response.json(summary);
    },
  });
  const operations = partyWorkspaceOperations(api.parties);
  const forwarded = createPartyWorkspaceClient((name, args) =>
    (operations[name] as (...values: unknown[]) => Promise<unknown>)(...args),
  );
  assert.deepEqual(await forwarded.summary({ asOfDate: "2026-11-30" }), summary);
  assert.equal(new URL(requests[0]!).pathname, "/parties/summary");
  assert.equal(new URL(requests[0]!).searchParams.toString(), "asOfDate=2026-11-30");
  await assert.rejects(async () => api.parties.summary({ page: 1 } as never));
  assert.equal(requests.length, 1);
  summary.toPayPaise = -1;
  await assert.rejects(api.parties.summary());
});
