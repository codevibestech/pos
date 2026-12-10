import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSessionController, executeLocalWorkspace, localWorkspacePermission } from '@pos/api-client';
import { OFFLINE_GRANT_SECONDS, OFFLINE_SIGNING_PREFIX, offlinePermissionsForRole, offlineRegistrySchema, type Role, type SessionResponse, defaultItemSettingsValues, localRecordSchema } from '@pos/contracts';
import { DesktopWorkspace } from './workspace.ts';
import { DesktopOfflineAccess } from './offline.ts';
import { DesktopStorageError } from './errors.ts';

const userId = '01900000-0000-7000-8000-000000000001';
const businessId = '01900000-0000-7000-8000-000000000002';
const otherBusiness = '01900000-0000-7000-8000-000000000003';
const itemId = '01900000-0000-7000-8000-000000000004';
const scope = { userId, businessId };
const scratch = resolve(fileURLToPath(new URL('../../../.scratch', import.meta.url)));

async function fixture(t: TestContext, publicPin = true) {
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
  let requests = 0,financial=false;
  const controller = createSessionController({ baseUrl: 'https://offline.test', read: () => session, write: value => { session = value; }, exclusive: work => work(), platform: 'windows',
    fetch: async (url, init) => {
      requests++;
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
          membershipSessionVersion: 1, deviceId: input.deviceId, nonce: input.nonce, permissions: offlinePermissionsForRole(role,input.financialVersion===1),...(input.financialVersion?{financialVersion:1,counterCode:'C1'}:{}), policyVersion: 1, issuedAt, expiresAt: issuedAt + OFFLINE_GRANT_SECONDS });
        return json({ payload, signature: sign(null, Buffer.from(OFFLINE_SIGNING_PREFIX + payload), pair.privateKey).toString('base64url') });
      }
      throw new Error('Unexpected fixture request');
    },
  });
  const open = (selected = scope) => DesktopWorkspace.open({ directory, baseUrl: 'https://offline.test', scope: selected,
    protection: { encrypt: value => Buffer.from(value), decrypt: value => value.toString() } });
  const makeAccess = () => new DesktopOfflineAccess({ ...(financial?{financial:true as const}:{}), controller, store, stateKey: 'offline', publicKey: publicPin ? publicKey : '', newId: randomUUID, wall: () => wall, monotonic: () => mono,
    open, businessId: () => session?.businessId ?? null });
  let access = makeAccess(); await access.config(); await access.restore();
  const complete = async (selected = scope) => {
    const workspace = await open(selected);
    // Synthetic completed Phase 4 fixture only; production enrollment never sets this marker.
    (workspace as unknown as { db: { exec(sql: string): void } }).db.exec('UPDATE sync_state SET bootstrap_complete=1'); workspace.close();
  };
  return { requests: () => requests, get access() { return access; }, enableFinancial(){financial=true;access=makeAccess();}, restart() { access = makeAccess(); }, open, complete, devices,
    network(value: boolean) { connected = value; }, deny() { denied = true; }, role(value: Role) { role = value; },
    advance(ms: number) { wall += ms; mono += ms; }, rollback(ms: number) { wall -= ms; mono += 1; },
    remaining: async () => {
      const view = await access.offlineStatus();
      if (!view) throw new Error('Fixture must be enrolled');
      const state = offlineRegistrySchema.parse(JSON.parse(memory.get('offline')!));
      return Date.parse(view.expiresAt) - state.entries.find(entry => entry.scope.businessId === businessId)!.clock!.effectiveTimeMs;
    },
    failState(value: boolean) { failStateWrite = value; },
  };
}

function command() { const mutationId = randomUUID(); return { command: { mutationId, operation: 'stock.adjust', resourceId: itemId,
  payload: { mutationId, itemId, godownId: 'main', qtyMilli: 1000, date: '2026-12-07' } } }; }

test('online login without a desktop public pin reports the setup action for every local module instead of falling back to HTTP', async t => {
  const f = await fixture(t, false);
  assert.equal((await f.access.restore())?.context.businessId, businessId);
  const before = f.requests();
  for (const area of ['parties', 'inventory', 'business'] as const) {
    const operation = area === 'parties' ? 'list' : area === 'inventory' ? 'listGodowns' : 'businessProfile';
    await assert.rejects(f.access.withAccess(scope, localWorkspacePermission(area, operation), async () => assert.fail('Unconfigured modules must not access local data')), error => {
      assert.ok(error instanceof DesktopStorageError);
      assert.equal(error.code, 'offline_not_enrolled');
      assert.match(error.message, /pnpm offline:keys/);
      return true;
    });
  }
  assert.equal(f.requests(), before);
});

test('module bridges save immediately without network, survive restart and enforce grant expiry and scope', async t => {
  const f=await fixture(t); await f.complete(); const workspace=await f.open();
  for (const record of [
    {entity:'godown',recordId:'main',version:1,value:{id:'main',name:'Main Godown',address:null,version:1,archived:false}},
    {entity:'item-settings',recordId:businessId,version:0,value:{businessId,version:0,updatedAt:null,updatedByUserId:null,values:defaultItemSettingsValues()}},
  ]) workspace.putConfirmed(localRecordSchema.parse(record));
  workspace.close();
  const run=(operation:string,args:unknown[]) => f.access.withAccess(scope,localWorkspacePermission('inventory',operation),async (_identity,local) => local.localTransaction(() => executeLocalWorkspace({area:'inventory',operation,args,scope,now:'2026-12-07T10:00:00.000Z',newId:randomUUID,read:()=>local.localData(),commit:save=>local.commit(save)})));
  const before=f.requests(); const input={id:itemId,mutationId:randomUUID(),name:'Offline synthetic item'};
  await run('createItem',[input,undefined,[{mutationId:randomUUID(),itemId,godownId:'main',qtyMilli:1250,date:'2026-12-01'}]]);
  assert.equal(f.requests(),before); f.network(false); f.restart(); await f.access.resume(); await f.access.config();
  const balance=await run('balances',[{itemId}]) as {totalQtyMilli:number}; assert.equal(balance.totalQtyMilli,1250);
  await run('createItem',[input]); assert.equal(f.requests(),before);
  await assert.rejects(f.access.withAccess({userId:randomUUID(),businessId},'workspace.read',async ()=>true),/enroll/);
  f.advance(OFFLINE_GRANT_SECONDS*1000+1);
  await assert.rejects(run('adjustStock',[{mutationId:randomUUID(),itemId,godownId:'main',qtyMilli:1000,date:'2026-12-01'}]),/before saving/);
  assert.equal((await run('balances',[{itemId}]) as {totalQtyMilli:number}).totalQtyMilli,1250);
  const retained=await f.open(); assert.equal(retained.pending().length,2); retained.close();
});

test('failed composite item setup rolls back all commands and local effects together', async t => {
  const f=await fixture(t); await f.complete(); const workspace=await f.open();
  workspace.putConfirmed({entity:'godown',recordId:'main',version:1,value:{id:'main',name:'Main Godown',address:null,version:1,archived:false}});
  workspace.putConfirmed({entity:'item-settings',recordId:businessId,version:0,value:{businessId,version:0,updatedAt:null,updatedByUserId:null,values:defaultItemSettingsValues()}});
  assert.throws(()=>workspace.localTransaction(()=>executeLocalWorkspace({area:'inventory',operation:'createItem',args:[{id:itemId,name:'Failed setup'},undefined,[{mutationId:randomUUID(),itemId,godownId:'main',qtyMilli:1000,date:'2099-01-01'}]],scope,now:'2026-12-07T10:00:00.000Z',newId:randomUUID,read:()=>workspace.localData(),commit:save=>workspace.commit(save)})),/future/);
  assert.equal(workspace.pending().length,0); assert.equal(workspace.localData().commands.length,0); workspace.close();
});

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

test('daily offline restarts preserve writes until the exact exclusive lease cutoff', async t => {
  const f = await fixture(t); await f.complete(); f.network(false);
  const before = f.requests();
  for (let day = 0; day < 7; day++) {
    f.restart();
    assert.equal((await f.access.resume()).offlineAccess?.canWrite, true);
    await f.access.commit(scope, command());
    if (day < 6) f.advance(24 * 60 * 60 * 1000);
  }
  f.advance(await f.remaining() - 1); f.restart();
  await f.access.commit(scope, command());
  f.advance(1); f.restart();
  assert.equal((await f.access.resume()).offlineAccess?.reason, 'offline_expired');
  await assert.rejects(f.access.commit(scope, command()), /before saving/);
  assert.equal(await f.access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.pending().length), 8);
  assert.equal(f.requests(), before);
  f.network(true); await f.access.restore(); f.network(false); f.restart();
  await f.access.commit(scope, command());
  assert.equal(await f.access.withAccess(scope, 'workspace.read', async (_identity, workspace) => workspace.pending().length), 9);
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

test('financial capability upgrades a still-valid legacy lease and obeys native seven-day write expiry',async t=>{
 const f=await fixture(t);await f.complete();await assert.rejects(f.access.withAccess(scope,'transaction.create',async()=>true),/not permitted/);
 f.enableFinancial();await f.access.restore();
 assert.equal(await f.access.withAccess(scope,'transaction.create',async(_identity,_workspace,_permissions,claims)=>claims.financialVersion),1);
 f.network(false);f.restart();await f.access.resume();
 assert.equal(await f.access.withAccess(scope,'transaction.create',async()=>true),true);
 f.advance(OFFLINE_GRANT_SECONDS*1000+1);
 await assert.rejects(f.access.withAccess(scope,'transaction.create',async()=>true),/before saving/);
 assert.equal(await f.access.withAccess(scope,'workspace.read',async()=>true),true);
});
