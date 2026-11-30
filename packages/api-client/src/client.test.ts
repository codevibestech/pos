import { test } from "node:test";
import assert from "node:assert/strict";
import { createApiClient, ApiError, type TokenStorage } from "./index.ts";
import { defaultInvoiceSettingsValues, invoiceSettingsCatalogs } from "@pos/contracts";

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

test('server validation issues retain useful field paths instead of an empty HTTP status message', async () => {
  const client = createApiClient({ baseUrl: 'https://example.test', tokens: storage().tokens,
    fetch: async () => json({ error: { code: 'validation_failed', issues: [
      { path: ['lines', 0, 'qtyMilli'], message: 'Expected a positive quantity' },
      { path: ['payments', 0, 'bankAccountId'], message: 'Select an active account' }, null,
    ] } }, 400),
  });
  await assert.rejects(client.items.list(), (failure: unknown) => failure instanceof ApiError &&
    failure.code === 'validation_failed' && failure.message.includes('lines.0.qtyMilli') && failure.message.includes('Select an active account'));
});

test("invoice settings validate requests before transport and retain a mutation across auth retry", async () => {
  const state = storage(); const bodies: unknown[] = []; let rotations = 0;
  const result = { invoiceSettings: {
    businessId: "00000000-0000-0000-0000-000000000002", schemaVersion: 1, version: 1,
    updatedAt: "2026-11-02T00:00:00.000Z", updatedByUserId: "00000000-0000-0000-0000-000000000001",
    values: defaultInvoiceSettingsValues(), bankAccountId: null, paymentQrBankAccountId: null, signatureAsset: null,
  } };
  const client = createApiClient({ baseUrl: "https://example.test/", tokens: state.tokens, fetch: async (url, init) => {
    if (String(url).endsWith("/auth/refresh")) { rotations++; return json(session); }
    if (String(url).endsWith("/invoice-settings/catalogs")) return json(invoiceSettingsCatalogs);
    if (init?.method === "PATCH") {
      bodies.push(JSON.parse(String(init.body)));
      if (new Headers(init.headers).get("authorization") === "Bearer old-access") return json({ error: { code: "unauthorized" } }, 401);
    }
    return json(result);
  } });
  const input = { mutationId: "019a3f35-622e-7d72-bc65-716e54ed16f6", baseVersion: 0, changes: { general: { showTimestamp: true } } };
  await assert.rejects(async () => client.invoiceSettings.patch({ ...input, baseVersion: -1 }));
  assert.equal(bodies.length, 0);
  assert.deepEqual(await client.invoiceSettings.catalogs(), invoiceSettingsCatalogs);
  assert.deepEqual(await client.invoiceSettings.patch(input), result);
  assert.deepEqual(bodies, [input, input]); assert.equal(rotations, 1);
  assert.deepEqual(await client.invoiceSettings.current(), result);
});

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
  await assert.rejects(async () => client.auth.register({
    phone: "invalid", password: "short", code: "123456",
    business: { id: "01900000-0000-7000-8000-000000000001", name: "Shop" },
  }));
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
