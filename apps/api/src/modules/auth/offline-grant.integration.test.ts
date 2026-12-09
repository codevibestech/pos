import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { generateKeyPairSync, randomInt, createPublicKey, verify } from 'node:crypto';
import { uuidv7 } from 'uuidv7';
import { OFFLINE_SIGNING_PREFIX, OFFLINE_GRANT_SECONDS, offlineGrantResponseSchema, offlineGrantClaimsSchema } from '@pos/contracts';

const databaseUrl = process.env.AUTH_TEST_DATABASE_URL;
test('offline grants recheck live session, tenant device, role and membership epoch over HTTP', { skip: !databaseUrl }, async t => {
  const pair = generateKeyPairSync('ed25519');
  process.env.OFFLINE_GRANT_PRIVATE_KEY = pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  process.env.OFFLINE_GRANT_PUBLIC_KEY = pair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  process.env.DATABASE_URL = databaseUrl!; process.env.JWT_SECRET ??= 'offline-test-secret-at-least-32-characters';
  process.env.NODE_ENV = 'test'; process.env.AUTH_METHOD = 'password';
  const { createApp } = await import('../../app.ts'); const { pool, closeDb } = await import('../../db/client.ts');
  const server = createApp().listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); await closeDb(); });
  const address = server.address(); assert.ok(address && typeof address === 'object'); const base = `http://127.0.0.1:${address.port}`;
  const call = async (path: string, body: unknown, token?: string) => {
    const response = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
    return { status: response.status, data: response.status === 204 ? null : await response.json() as any, headers: response.headers };
  };
  const phone = `+91${randomInt(6_000_000_000, 9_999_999_999)}`; const businessId = uuidv7(); const deviceId = uuidv7();
  await call('/auth/register/otp/request', { phone });
  const registration = await call('/auth/register', { phone, password: 'eight123', code: '123456', business: { id: businessId, name: 'Offline grant synthetic fixture' }, deviceId, platform: 'windows' });
  assert.equal(registration.status, 201); let session = registration.data;
  const identity = await (await fetch(base + '/account/me', { headers: { authorization: `Bearer ${session.accessToken}` } })).json() as any;
  const request = () => ({ deviceId, nonce: uuidv7(), refreshToken: session.refreshToken });
  await t.test('owner receives signed exact seven-day local operation permissions', async () => {
    const result = await call('/auth/offline-grant', request(), session.accessToken); assert.equal(result.status, 200);
    assert.equal(result.headers.get('cache-control'), 'no-store'); const envelope = offlineGrantResponseSchema.parse(result.data);
    const claims = offlineGrantClaimsSchema.parse(JSON.parse(envelope.payload));
    assert.equal(claims.businessId, businessId); assert.equal(claims.userId, identity.userId); assert.equal(claims.deviceId, deviceId);
    assert.equal(claims.expiresAt - claims.issuedAt, OFFLINE_GRANT_SECONDS); assert.ok(claims.permissions.includes('party.patch'));
    const publicKey = createPublicKey({ key: Buffer.from(process.env.OFFLINE_GRANT_PUBLIC_KEY!, 'base64'), type: 'spki', format: 'der' });
    assert.equal(verify(null, Buffer.from(OFFLINE_SIGNING_PREFIX + envelope.payload), publicKey, Buffer.from(envelope.signature, 'base64url')), true);
  });
  await t.test('financial-v1 is opt-in and signs the registered counter code and financial permissions',async()=>{
    const old=await call('/auth/offline-grant',request(),session.accessToken);const legacy=offlineGrantClaimsSchema.parse(JSON.parse(old.data.payload));assert.equal(legacy.financialVersion,undefined);assert.ok(!legacy.permissions.includes('transaction.create'));
    const result=await call('/auth/offline-grant',{...request(),financialVersion:1},session.accessToken);assert.equal(result.status,200);const claims=offlineGrantClaimsSchema.parse(JSON.parse(result.data.payload));assert.equal(claims.financialVersion,1);assert.ok(claims.counterCode);assert.ok(claims.permissions.includes('transaction.create'));assert.ok(claims.permissions.includes('invoice.revise'));
  });
  await t.test('body cannot select tenant or permissions; missing auth and mismatched device denied', async () => {
    assert.equal((await call('/auth/offline-grant', { ...request(), businessId: uuidv7(), permissions: ['party.patch'] }, session.accessToken)).status, 400);
    assert.equal((await call('/auth/offline-grant', request())).status, 401);
    assert.equal((await call('/auth/offline-grant', { ...request(), deviceId: uuidv7() }, session.accessToken)).status, 403);
  });
  await t.test('used refresh proof is rejected; rotated live proof works', async () => {
    const old = session; const rotated = await call('/auth/refresh', { refreshToken: old.refreshToken }); assert.equal(rotated.status, 200); session = rotated.data;
    assert.equal((await call('/auth/offline-grant', { deviceId, nonce: uuidv7(), refreshToken: old.refreshToken }, session.accessToken)).status, 403);
    assert.equal((await call('/auth/offline-grant', request(), session.accessToken)).status, 200);
  });
  await t.test('current non-owner role receives reads only even with an old owner bearer', async () => {
    await pool.query('UPDATE memberships SET role=$1 WHERE user_id=$2 AND business_id=$3', ['staff', identity.userId, businessId]);
    const result = await call('/auth/offline-grant', request(), session.accessToken); assert.equal(result.status, 200);
    const claims = offlineGrantClaimsSchema.parse(JSON.parse(result.data.payload)); assert.equal(claims.role, 'staff'); assert.deepEqual(claims.permissions, ['workspace.read']);
  });
  await t.test('revocation epoch and logout prevent issuance despite retained bearer tokens', async () => {
    await pool.query('UPDATE memberships SET session_version=session_version+1 WHERE user_id=$1 AND business_id=$2', [identity.userId, businessId]);
    assert.equal((await call('/auth/offline-grant', request(), session.accessToken)).status, 403);
    await pool.query('UPDATE memberships SET session_version=session_version-1 WHERE user_id=$1 AND business_id=$2', [identity.userId, businessId]);
    await call('/auth/logout', { refreshToken: session.refreshToken });
    assert.equal((await call('/auth/offline-grant', request(), session.accessToken)).status, 403);
  });
});
