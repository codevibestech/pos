import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionController } from './session.ts';
import { createRotationJournal } from './rotation-journal.ts';
import type { SessionResponse, BusinessCreationCheckpoint, BusinessProfile } from '@pos/contracts';
const actor = '01900000-0000-7000-8000-000000000001', oldId = '01900000-0000-7000-8000-000000000002', newId = '01900000-0000-7000-8000-000000000003';
const input = { id: newId, mutationId: '01900000-0000-7000-8000-000000000004', name: 'Created shop', businessType: 'retailer', industry: '', registration: 'sole-proprietorship' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
function fixture(first = false) {
  let session: SessionResponse | null = { accessToken: 'initial', refreshToken: 'initial-refresh-token-long-enough', expiresIn: 3600, businessId: first ? null : oldId, businesses: first ? [] : [{ id: oldId, name: 'Existing shop', role: 'owner' }], deviceId: null, counterCode: null };
  let checkpoint: BusinessCreationCheckpoint | null = null, version = 1, createCalls = 0, patchCalls = 0, rotations = 0, losePatch = false, loseCreate = false, loseSwitch = false, conflictPatch = false, matchingConflict = false;
  const contexts = new Map<string, string | null>([['initial', first ? null : oldId]]);
  const published: (string | null)[] = [], patches: unknown[] = [];
  const profile = (id: string): BusinessProfile => ({ id, name: id === newId ? input.name : 'Existing shop', phone: null, email: null, billingAddress: null, stateCode: null, pincode: null, city: null, gstRegistered: null, gstin: null, panNumber: null, businessTypes: id===newId&&matchingConflict?['retailer']:[], industryType: null, registrationType: id===newId&&matchingConflict?'sole-proprietorship':null, customFields: [], version, updatedAt: '2026-11-06T00:00:00Z', updatedByUserId: actor });
  const markers = new Map<string, string>();
  const rotation = createRotationJournal(() => ({ getItem: key => markers.get(key) ?? null, setItem: (key, value) => { markers.set(key, value); }, removeItem: key => { markers.delete(key); } }), 'rotation', async (token) => token);
  const controller = createSessionController({ rotation, baseUrl: 'https://test.local', read: () => session, write: value => { session = value; published.push(value?.businessId ?? null); }, exclusive: async (run) => run(), creationStore: { read: () => checkpoint, write: value => { checkpoint = value; } }, fetch: async (url, init) => {
      const path = new URL(String(url)).pathname, body = init?.body ? JSON.parse(String(init.body)) : null;
      const current = contexts.get(new Headers(init?.headers).get('authorization')?.replace('Bearer ', '') ?? '');
      if (path === '/account/me')
        return json({ userId: actor, businessId: current ?? null, role: current ? 'owner' : null, deviceId: null });
      if (path === '/account/businesses') {
        createCalls++;
        assert.equal('stateCode' in body, false);
        if (createCalls > 1)
          return json({ error: { code: 'conflict', message: 'Business already exists' } }, 409);
        if (loseCreate) {
          loseCreate = false;
          throw new Error('create response lost');
        }
        return json({ business: { id: newId, name: input.name, role: 'owner' } }, 201);
      }
      if (path === '/auth/switch-business' || path === '/auth/refresh') {
        rotations++;
        const businessId = body.businessId ?? session?.businessId ?? newId, accessToken = 'access-' + rotations;
        contexts.set(accessToken, businessId);
        if (loseSwitch) {
          loseSwitch = false;
          throw new Error('switch response lost');
        }
        return json({ accessToken, refreshToken: 'rotated-refresh-token-long-enough-' + rotations, expiresIn: 3600, businessId, businesses: [...(first ? [] : [{ id: oldId, name: 'Existing shop', role: 'owner' }]), { id: newId, name: input.name, role: 'owner' }], deviceId: null, counterCode: null });
      }
      if (path === '/businesses/current' && init?.method === 'PATCH') {
        assert.equal(current, newId);
        patchCalls++;
        patches.push(body);
        version = 2;
        if(conflictPatch)return json({error:{code:'conflict',message:'Changed version'}},409);
        if (losePatch) {
          losePatch = false;
          throw new Error('patch response lost');
        }
        return json({ business: { ...profile(newId), businessTypes: ['retailer'], registrationType: 'sole-proprietorship' } });
      }
      if (path === '/businesses/current')
        return json({ business: profile(current!) });
      throw new Error('Unexpected path ' + path);
    } });
  return { controller, published, patches, get session() { return session; }, get checkpoint() { return checkpoint; }, get createCalls() { return createCalls; }, get patchCalls() { return patchCalls; }, conflict: (matching:boolean) => {conflictPatch=true;matchingConflict=matching;},loseSwitch: () => { loseSwitch = true; }, losePatch: () => { losePatch = true; }, loseCreate: () => { loseCreate = true; } };
}
test('creation classifies the new tenant and publishes only the restored original context', async () => {
  const state = fixture();
  await state.controller.completeBusinessCreation(input);
  assert.equal(state.createCalls, 1);
  assert.equal(state.patchCalls, 1);
  assert.deepEqual(state.published, [oldId]);
  assert.equal(state.session?.businessId, oldId);
  assert.equal(state.checkpoint, null);
});
test('first business is selected after successful creation', async () => {
  const state = fixture(true);
  await state.controller.completeBusinessCreation(input);
  assert.equal(state.session?.businessId, newId);
  assert.deepEqual(state.published, [newId]);
});
test('lost metadata response retries only the original patch and restores current business', async () => {
  const state = fixture();
  state.losePatch();
  await assert.rejects(state.controller.completeBusinessCreation(input), /response lost/);
  assert.equal(state.session?.businessId, oldId);
  assert.equal(state.checkpoint?.created, true);
  await state.controller.completeBusinessCreation(input);
  assert.equal(state.createCalls, 1);
  assert.equal(state.patchCalls, 2);
  assert.deepEqual(state.patches[0], state.patches[1]);
  assert.equal(state.checkpoint, null);
});
test('ambiguous create response reconciles exact retained UUID and actor before classifying', async () => {
  const state = fixture();
  state.loseCreate();
  await assert.rejects(state.controller.completeBusinessCreation(input), /response lost/);
  await assert.rejects(state.controller.completeBusinessCreation({ ...input, name: 'Edited' }), /pending business/);
  await state.controller.completeBusinessCreation(input);
  assert.equal(state.createCalls, 2);
  assert.equal(state.patchCalls, 1);
  assert.equal(state.session?.businessId, oldId);
});
test('profile reads and writes reject a different selected business before sending', async () => {
  const state = fixture();
  await assert.rejects(state.controller.businessProfile(newId), /Business changed/);
  await assert.rejects(state.controller.saveBusinessProfile(newId, { mutationId: input.mutationId, baseVersion: 1, changes: { city: 'Delhi' } }), /Business changed/);
});
test('ambiguous temporary rotation clears local tokens instead of replaying the consumed refresh token', async () => {
  const state = fixture();
  state.loseSwitch();
  await assert.rejects(state.controller.completeBusinessCreation(input), /Sign in again/);
  assert.equal(state.session, null);
  assert.equal(state.checkpoint?.created, true);
  await assert.rejects(state.controller.completeBusinessCreation(input), /Sign in again/);
  assert.equal(state.createCalls, 1);
});

test('classification conflict preserves checkpoint and original tenant unless the saved end state already matches',async()=>{
  const rejected=fixture();rejected.conflict(false);
  await assert.rejects(rejected.controller.completeBusinessCreation(input),/classification changed/);
  assert.equal(rejected.session?.businessId,oldId);assert.equal(rejected.checkpoint?.complete,false);assert.equal(rejected.createCalls,1);
  const matching=fixture();matching.conflict(true);await matching.controller.completeBusinessCreation(input);
  assert.equal(matching.session?.businessId,oldId);assert.equal(matching.checkpoint,null);assert.equal(matching.createCalls,1);
});
