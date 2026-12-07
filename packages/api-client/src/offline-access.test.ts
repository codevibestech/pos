import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApiClient, ApiError } from './index.ts';
import { permitsOfflineFallback, verifyOfflineGrant } from './offline-access.ts';

test('offline issuance rebuilds its refresh proof after coordinated token rotation', async () => {
  let access = 'old'; let refresh = 'old-refresh-token-long-enough'; const bodies: any[] = [];
  const client = createApiClient({ baseUrl: 'https://example.invalid', tokens: {
    getAccessToken: async () => access, getRefreshToken: async () => refresh,
    saveTokens: async (a, r) => { access = a; refresh = r; }, clearTokens: async () => {},
  }, fetch: async (url, init) => {
    const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
    if (String(url).endsWith('/refresh')) return json({ accessToken: 'new', refreshToken: 'new-refresh-token-long-enough', expiresIn: 3600, businessId: null, businesses: [], deviceId: null, counterCode: null });
    bodies.push(JSON.parse(String(init?.body)));
    return access === 'old' ? json({ error: { code: 'unauthorized' } }, 401) : json({ payload: '{}', signature: 'A'.repeat(86) });
  } });
  const input = { deviceId: '01900000-0000-7000-8000-000000000001', nonce: '01900000-0000-7000-8000-000000000002' };
  await client.auth.offlineGrant(input);
  assert.deepEqual(bodies.map(body => body.refreshToken), ['old-refresh-token-long-enough', 'new-refresh-token-long-enough']);
  assert.equal(bodies[0].nonce, bodies[1].nonce);
});
test('only connectivity failures may use cached authorization', () => {
  for (const error of [new TypeError('fetch failed'), new DOMException('timeout', 'TimeoutError'), new ApiError(503, 'database_unavailable', 'Unavailable')]) assert.equal(permitsOfflineFallback(error), true);
  for (const error of [new ApiError(401, 'unauthorized', 'Expired'), new ApiError(403, 'membership_revoked', 'Revoked'), new ApiError(409, 'conflict', 'Account changed'), new Error('Secure storage failed')]) assert.equal(permitsOfflineFallback(error), false);
});

test('verified bytes must also match every expected workspace and issuance binding', async () => {
  const id = '01900000-0000-7000-8000-000000000001';
  const expected = { userId: id, businessId: id, deviceId: id, nonce: id, keyId: 'a'.repeat(64) };
  const claims = { ...expected, version: 1, issuer: 'pos-api', audience: 'pos-offline', businessName: 'Synthetic', membershipSessionVersion: 1,
    role: 'staff', permissions: ['workspace.read'], policyVersion: 1, issuedAt: 1000, expiresAt: 605800 };
  const envelope = { payload: JSON.stringify(claims), signature: 'A'.repeat(86) };
  assert.equal((await verifyOfflineGrant(envelope, expected, () => true)).businessId, id);
  await assert.rejects(verifyOfflineGrant(envelope, expected, () => false), /signature/);
  for (const field of ['userId', 'businessId', 'deviceId', 'nonce', 'keyId'] as const) {
    await assert.rejects(verifyOfflineGrant(envelope, { ...expected, [field]: field === 'keyId' ? 'b'.repeat(64) : '01900000-0000-7000-8000-000000000002' }, () => true), /identity changed/);
  }
});
