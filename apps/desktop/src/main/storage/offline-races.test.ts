import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { createSessionController } from '@pos/api-client';
import { OFFLINE_SIGNING_PREFIX, offlinePermissionsForRole, offlineStoredEnrollmentSchema, type SessionResponse, type LocalWorkspaceScope } from '@pos/contracts';
import { DesktopOfflineAccess } from './offline.ts';
import type { DesktopWorkspace } from './workspace.ts';

function barrier() {
  let start!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { start = resolve; });
  const held = new Promise<void>(resolve => { release = resolve; });
  return { started, release, wait: async () => { start(); await held; } };
}

async function fixture() {
  const userId = randomUUID(), businessId = randomUUID(), otherBusiness = randomUUID();
  const scope = { userId, businessId };
  const keys = generateKeyPairSync('ed25519'); const publicDer = keys.publicKey.export({ type: 'spki', format: 'der' });
  const keyId = createHash('sha256').update(publicDer).digest('hex');
  const memory = new Map<string, string>();
  const enrollments = new Map<string, ReturnType<typeof offlineStoredEnrollmentSchema.parse>>();
  let clock = 1_800_000_000_000;
  let session: SessionResponse | null = { accessToken: 'access', refreshToken: 'synthetic-refresh-token-long-enough', expiresIn: 3600,
    businessId, deviceId: null, counterCode: null, businesses: [businessId, otherBusiness].map(id => ({ id, name: 'Synthetic', role: 'owner' })) };
  let queue: Promise<unknown> = Promise.resolve();
  let grantPause: ReturnType<typeof barrier> | undefined, openPause: ReturnType<typeof barrier> | undefined;
  const controller = createSessionController({ baseUrl: 'https://offline-race.test', platform: 'windows',
    read: () => session, write: value => { session = value; },
    exclusive: work => { const next = queue.then(work); queue = next.catch(() => {}); return next; },
    fetch: async (url, init) => {
      const path = new URL(String(url)).pathname;
      const json = (value: unknown) => new Response(JSON.stringify(value));
      if (path === '/auth/config') return json({ method: 'password', registrationEnabled: true });
      if (path === '/account/me') return json({ userId, businessId: session!.businessId, deviceId: session!.deviceId, role: 'owner' });
      if (path === '/auth/logout') return new Response(null, { status: 204 });
      const input = JSON.parse(String(init?.body));
      if (path === '/auth/switch-business') return json({ ...session, businessId: input.businessId, deviceId: input.deviceId, counterCode: 'C1' });
      if (path === '/auth/offline-grant') {
        const issuedAt = Math.floor(clock / 1000);
        const payload = JSON.stringify({ version: 1, issuer: 'pos-api', audience: 'pos-offline', keyId, userId, businessId: session!.businessId,
          businessName: 'Synthetic', deviceId: input.deviceId, membershipSessionVersion: 1, role: 'owner', permissions: offlinePermissionsForRole('owner'),
          policyVersion: 1, issuedAt, expiresAt: issuedAt + 604800, nonce: input.nonce });
        const envelope = { payload, signature: sign(null, Buffer.from(OFFLINE_SIGNING_PREFIX + payload), keys.privateKey).toString('base64url') };
        const pause = grantPause; grantPause = undefined; await pause?.wait();
        return json(envelope);
      }
      throw new Error('Unexpected synthetic request');
    },
  });
  const access = new DesktopOfflineAccess({ controller, businessId: () => session?.businessId ?? null, stateKey: 'offline',
    store: { getItem: key => memory.get(key) ?? null, setItem: (key, value) => { memory.set(key, value); }, removeItem: key => { memory.delete(key); } },
    publicKey: publicDer.toString('base64'), newId: randomUUID, wall: () => clock, monotonic: () => performance.now(),
    open: async (selected: LocalWorkspaceScope) => {
      const pause = openPause; openPause = undefined; await pause?.wait();
      const key = selected.userId + ':' + selected.businessId;
      // Only the storage boundary is in memory; session serialization and signed authorization are real.
      const workspace = {
        saveEnrollment: (_deviceId: string, input: unknown) => { enrollments.set(key, offlineStoredEnrollmentSchema.parse(input)); },
        readEnrollment: () => enrollments.get(key) ?? null,
        status: () => ({ schemaVersion: 5, pendingCount: 0, conflictCount: 0, bootstrapComplete: true, requiresOnlineValidation: false }),
        projectedRecord: () => null, close: () => {},
      } satisfies Pick<DesktopWorkspace, 'saveEnrollment' | 'readEnrollment' | 'status' | 'projectedRecord' | 'close'>;
      return workspace as unknown as DesktopWorkspace;
    },
  });
  await access.config(); await access.restore();
  return { access, controller, scope, otherBusiness,
    advanceToRenewal: () => { clock += 6 * 24 * 60 * 60 * 1000; },
    pauseGrant: () => (grantPause = barrier()), pauseOpen: () => (openPause = barrier()),
  };
}

for (const reason of ['signed-out', 'revoked', 'selection-cleared'] as const) test(`an in-flight renewal cannot undo ${reason}`, async () => {
  const f = await fixture(); f.advanceToRenewal(); const pause = f.pauseGrant();
  const renewal = f.access.restore(); const rejected = assert.rejects(renewal, /authorization changed/i);
  await pause.started;
  if (reason === 'selection-cleared') f.access.clearSelection();
  else f.access.lockCurrent(reason);
  const logout = reason === 'signed-out' ? f.controller.logout() : Promise.resolve();
  pause.release(); await rejected; await logout;
  assert.equal(f.access.selectedScope(), null);
  await assert.rejects(f.access.resume());
  await assert.rejects(f.access.withAccess(f.scope, 'workspace.read', async () => true));
});

test('an old renewal cannot overwrite an enrolled business switch or lock its grant', async () => {
  const f = await fixture(); await f.access.switchBusiness(f.otherBusiness); await f.access.switchBusiness(f.scope.businessId);
  f.advanceToRenewal(); const pause = f.pauseGrant();
  const renewal = f.access.restore(); const rejected = assert.rejects(renewal, /authorization changed/i);
  await pause.started; await f.access.switchBusiness(f.otherBusiness); pause.release(); await rejected;
  assert.equal((await f.access.resume()).context.businessId, f.otherBusiness);
});

test('a stale local read cannot overwrite or relock a later authorized enrollment', async () => {
  const f = await fixture(); const pause = f.pauseOpen();
  const oldRead = f.access.resume(); const rejected = assert.rejects(oldRead, /authorization changed/i);
  await pause.started; f.access.lockCurrent('revoked'); await f.access.restore();
  pause.release(); await rejected;
  assert.equal((await f.access.resume()).offlineAccess?.canWrite, true);
});
