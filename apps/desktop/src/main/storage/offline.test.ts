import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessionController } from '@pos/api-client';
import { OFFLINE_GRANT_SECONDS, OFFLINE_SIGNING_PREFIX, offlinePermissionsForRole, type Role, type SessionResponse } from '@pos/contracts';
import { DesktopWorkspace } from './workspace.ts';
import { DesktopOfflineAccess } from './offline.ts';

const userId = '01900000-0000-7000-8000-000000000001';
const businessId = '01900000-0000-7000-8000-000000000002';
const otherBusiness = '01900000-0000-7000-8000-000000000003';
const itemId = '01900000-0000-7000-8000-000000000004';
const scope = { userId, businessId };
const scratch = resolve(fileURLToPath(new URL('../../../.scratch', import.meta.url)));

async function fixture(t: TestContext) {
  mkdirSync(scratch, { recursive: true }); const directory = mkdtempSync(join(scratch, 'offline-'));
  t.after(() => { assert.ok(directory.startsWith(scratch)); rmSync(directory, { recursive: true, force: true }); });
  const pair = generateKeyPairSync('ed25519'); const publicDer = pair.publicKey.export({ type: 'spki', format: 'der' });
  const publicKey = publicDer.toString('base64'); const keyId = createHash('sha256').update(publicDer).digest('hex');
  let failStateWrite = false;
  const memory = new Map<string, string>(); const store = { getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { if (key === 'offline' && failStateWrite) throw new Error('Secure state write failed'); memory.set(key, value); },
    removeItem: (key: string) => { memory.delete(key); } };
  let wall = 1_800_000_000_000, mono = 0, connected = true, denied = false, role: Role = 'owner';
  let session: SessionResponse | null = { accessToken: 'access', refreshToken: 'refresh-token-long-enough', expiresIn: 3600, businessId, deviceId: null, counterCode: null,
    businesses: [{ id: businessId, name: 'A', role }, { id: otherBusiness, name: 'B', role }] };
  const devices = new Set<string>();
  const controller = createSessionController({ baseUrl: 'https://offline.test', read: () => session, write: value => { session = value; }, exclusive: work => work(), platform: 'windows',
    fetch: async (url, init) => {
      if (!connected) throw new TypeError('fetch failed');
      mono += 5; wall += 5;
      const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
      if (denied) return json({ error: { code: 'membership_revoked', message: 'Revoked' } }, 403);
      if (String(url).endsWith('/auth/config')) return json({ method: 'password', registrationEnabled: true });
      if (String(url).endsWith('/account/me')) return json({ userId, businessId: session!.businessId, role, deviceId: session!.deviceId });
      const input = JSON.parse(String(init?.body));
      if (String(url).endsWith('/switch-business')) {
        if (input.deviceId) devices.add(input.deviceId);
        return json({ ...session, businessId: input.businessId, deviceId: input.deviceId, counterCode: 'C1' });
      }
      if (String(url).endsWith('/offline-grant')) {
        assert.equal(input.refreshToken, session!.refreshToken);
        const issuedAt = Math.floor(wall / 1000);
        const payload = JSON.stringify({ version: 1, issuer: 'pos-api', audience: 'pos-offline', keyId, userId, businessId: session!.businessId, businessName: 'Synthetic', role,
          membershipSessionVersion: 1, deviceId: input.deviceId, nonce: input.nonce, permissions: offlinePermissionsForRole(role), policyVersion: 1, issuedAt, expiresAt: issuedAt + OFFLINE_GRANT_SECONDS });
        return json({ payload, signature: sign(null, Buffer.from(OFFLINE_SIGNING_PREFIX + payload), pair.privateKey).toString('base64url') });
      }
      throw new Error('Unexpected fixture request');
    },
  });
  const open = (selected = scope) => DesktopWorkspace.open({ directory, baseUrl: 'https://offline.test', scope: selected,
    protection: { encrypt: value => Buffer.from(value), decrypt: value => value.toString() } });
  const makeAccess = () => new DesktopOfflineAccess({ controller, store, stateKey: 'offline', publicKey, newId: randomUUID, wall: () => wall, monotonic: () => mono,
    open, businessId: () => session?.businessId ?? null });
  let access = makeAccess(); await access.config(); await access.restore();
  const complete = async (selected = scope) => {
    const workspace = await open(selected);
    // Synthetic completed Phase 4 fixture only; production enrollment never sets this marker.
    (workspace as unknown as { db: { exec(sql: string): void } }).db.exec('UPDATE sync_state SET bootstrap_complete=1'); workspace.close();
  };
  return { get access() { return access; }, restart() { access = makeAccess(); }, open, complete, devices,
    network(value: boolean) { connected = value; }, deny() { denied = true; }, role(value: Role) { role = value; },
    advance(ms: number) { wall += ms; mono += ms; }, rollback(ms: number) { wall -= ms; mono += 1; },
    failState(value: boolean) { failStateWrite = value; },
  };
}

function command() { const mutationId = randomUUID(); return { command: { mutationId, operation: 'stock.adjust', resourceId: itemId,
  payload: { mutationId, itemId, godownId: 'main', qtyMilli: 1000, date: '2026-12-07' } } }; }

test('persistent device enrolls once, and complete workspace resumes after restart without exposing tokens', async t => {
  const f = await fixture(t); await f.complete(); assert.equal(f.devices.size, 1);
  f.restart(); await f.access.restore(); assert.equal(f.devices.size, 1);
  f.network(false); f.restart(); const snapshot = await f.access.restore();
  assert.equal(snapshot?.offlineAccess?.reason, 'ready'); assert.equal(snapshot?.context.userId, userId); assert.equal(snapshot?.offlineAccess?.canWrite, true);
  assert.equal(JSON.stringify(snapshot).includes('refreshToken'), false); assert.equal(JSON.stringify(snapshot).includes('signature'), false);
});
test('incomplete bootstrap permits recovery but never local business writes', async t => {
  const f = await fixture(t); f.network(false);
  assert.equal((await f.access.restore())?.offlineAccess?.reason, 'bootstrap_required');
  await assert.rejects(f.access.commit(scope, command()), /before saving/);
  assert.equal(await f.access.withAccess(scope, 'recovery.export', async () => true), true);
});
test('seven-day expiry preserves commands/read recovery and requires online renewal to write again', async t => {
  const f = await fixture(t); await f.complete(); f.network(false); const saved = command(); await f.access.commit(scope, saved);
  f.advance(OFFLINE_GRANT_SECONDS * 1000 + 1); f.restart();
  assert.equal((await f.access.restore())?.offlineAccess?.reason, 'offline_expired'); await assert.rejects(f.access.commit(scope, command()), /before saving/);
  assert.equal(await f.access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.pending().length), 1);
  f.network(true); await f.access.restore(); f.network(false); assert.equal((await f.access.restore())?.offlineAccess?.canWrite, true);
  assert.equal(await f.access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.pending().length), 1);
});
test('rollback is latched through restart and an old database backup cannot reset authorization', async t => {
  const f = await fixture(t); await f.complete(); const workspace = await f.open(); const backup = join(workspace.filename, '..', 'test.pos-backup'); await workspace.backup(backup); workspace.close();
  f.network(false); f.advance(1000); await f.access.restore(); f.rollback(100); f.restart();
  assert.equal((await f.access.restore())?.offlineAccess?.reason, 'clock_rollback'); await assert.rejects(f.access.commit(scope, command()), /before saving/);
  const restored = await f.open(); await restored.restore(backup); restored.close();
  await assert.rejects(f.access.restore(), /recovered workspace/);
});
test('offline switching uses only enrolled businesses of the active account and leaves queues scoped', async t => {
  const f = await fixture(t); await f.complete(); await f.access.commit(scope, command());
  await f.access.switchBusiness(otherBusiness); await f.complete({ userId, businessId: otherBusiness }); assert.equal(f.devices.size, 2);
  f.network(false); await f.access.switchBusiness(businessId);
  assert.equal((await f.access.restore())?.context.businessId, businessId);
  assert.equal(await f.access.authorizeStorage(scope, 'status', undefined, async () => true), true);
  await assert.rejects(f.access.switchBusiness(randomUUID()), /enroll/);
  assert.equal(await f.access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.pending().length), 1);
});
test('logout and known revocation lock offline resume while preserving pending work', async t => {
  const f = await fixture(t); await f.complete(); await f.access.commit(scope, command()); f.access.lockCurrent('signed-out');
  f.network(false); await assert.rejects(f.access.restore(), /Initial sign-in/);
  let workspace = await f.open(); assert.equal(workspace.pending().length, 1); workspace.close();
  f.network(true); await f.access.restore(); f.deny(); await assert.rejects(f.access.restore(), /Revoked/);
  f.network(false); await assert.rejects(f.access.restore(), /Initial sign-in/);
  workspace = await f.open(); assert.equal(workspace.pending().length, 1); workspace.close();
});
test('online demotion replaces old owner permissions and denies private metadata and writes offline', async t => {
  const f = await fixture(t); await f.complete(); f.role('staff'); await f.access.restore(); f.network(false);
  const snapshot = await f.access.restore(); assert.equal(snapshot?.context.role, 'staff'); assert.equal(snapshot?.offlineAccess?.canWrite, false);
  await assert.rejects(f.access.commit(scope, command()), /not permitted/);
  await assert.rejects(f.access.withAccess(scope, 'party-bank.read', async () => true), /not permitted/);
  assert.equal(await f.access.withAccess(scope, 'workspace.read', async () => true), true);
});
test('changed grant bytes cannot authorize local actions', async t => {
  const f = await fixture(t); await f.complete(); const workspace = await f.open();
  const online = await f.access.restore(); const enrollment = workspace.readEnrollment(online!.context.deviceId!)!;
  workspace.saveEnrollment(online!.context.deviceId!, { ...enrollment, grant: { ...enrollment.grant, payload: enrollment.grant.payload.replace('Synthetic', 'Tampered') } }); workspace.close();
  f.network(false); await assert.rejects(f.access.restore(), /signature/);
});

test('logout remains locked after a failed state rewrite and restart, without deleting device identity or commands', async t => {
  const f = await fixture(t); await f.complete(); await f.access.commit(scope, command());
  f.failState(true); assert.throws(() => f.access.lockCurrent('signed-out'), /state write failed/); f.failState(false);
  f.network(false); f.restart(); await assert.rejects(f.access.restore(), /enroll/);
  const workspace = await f.open(); assert.equal(workspace.pending().length, 1); workspace.close();
  f.network(true); await f.access.restore(); assert.equal(f.devices.size, 1);
});
