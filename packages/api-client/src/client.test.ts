import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiClient, ApiError, type TokenStorage } from "./index.ts";

function storage() {
  let access: string | null = "old-access";
  let refresh: string | null = "old-refresh-token-long-enough";
  let cleared = 0;
  const tokens: TokenStorage = {
    getAccessToken: async () => access, getRefreshToken: async () => refresh,
    saveTokens: async (a, r) => { access = a; refresh = r; },
    clearTokens: async () => { access = null; refresh = null; cleared++; },
  };
  return { tokens, cleared: () => cleared, refresh: () => refresh };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json" },
});
const session = { accessToken: "new-access", refreshToken: "new-refresh-token-long-enough", expiresIn: 3600,
  businessId: null, businesses: [], deviceId: null, counterCode: null };

test("concurrent 401s rotate once and validate responses through shared contracts", async () => {
  const state = storage(); let rotations = 0;
  const request: typeof fetch = async (url, init) => {
    if (String(url).endsWith("/auth/refresh")) { rotations++; return json(session); }
    return new Headers(init?.headers).get("authorization") === "Bearer new-access"
      ? json({ items: [] }) : json({ error: { code: "unauthorized" } }, 401);
  };
  const client = createApiClient({ baseUrl: "https://example.test/", tokens: state.tokens, fetch: request });
  const results = await Promise.all([client.items.list(), client.items.list(), client.items.list()]);
  assert.deepEqual(results, [{ items: [] }, { items: [] }, { items: [] }]);
  assert.equal(rotations, 1); assert.equal(state.cleared(), 0);
});
test("temporary refresh failures preserve credentials; revoked sessions clear them", async () => {
  for (const status of [503, 401]) {
    const state = storage();
    const request: typeof fetch = async (url) => String(url).endsWith("/auth/refresh")
      ? json({ error: { code: status === 503 ? "unavailable" : "unauthorized", message: "Rejected" } }, status)
      : json({ error: { code: "unauthorized" } }, 401);
    const client = createApiClient({ baseUrl: "https://example.test", tokens: state.tokens, fetch: request });
    await assert.rejects(client.items.list(), (error: unknown) => error instanceof ApiError && error.status === status);
    assert.equal(state.cleared(), status === 401 ? 1 : 0);
    if (status === 503) assert.equal(state.refresh(), "old-refresh-token-long-enough");
  }
});
test("client rejects invalid input before sending it, and rejects invalid server data", async () => {
  let sent = 0; const state = storage();
  const client = createApiClient({ baseUrl: "https://example.test", tokens: state.tokens,
    fetch: async () => { sent++; return json({ wrongShape: true }); } });
  await assert.rejects(async () => client.auth.register({ phone: "invalid", password: "short" }));
  assert.equal(sent, 0);
  await assert.rejects(client.businesses.current()); assert.equal(sent, 1);
});
test("anonymous requests do not refresh, and a retry cannot loop forever", async () => {
  const state = storage(); let rotations = 0; let requests = 0;
  const client = createApiClient({ baseUrl: "https://example.test", tokens: state.tokens,
    fetch: async (url) => {
      requests++;
      if (String(url).endsWith("/auth/refresh")) { rotations++; return json(session); }
      return json({ error: { code: "unauthorized" } }, 401);
    } });
  await assert.rejects(client.auth.config()); assert.equal(rotations, 0);
  await assert.rejects(client.items.list()); assert.equal(rotations, 1); assert.equal(requests, 4);
});
