import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionController } from './session.ts';
import type { SessionResponse } from '@pos/contracts';

const initial: SessionResponse = { accessToken: 'old', refreshToken: 'refresh-token-long-enough-old', expiresIn: 3600,
  businessId: null, businesses: [], deviceId: null, counterCode: null };
function fixture(request: typeof fetch) {
  let stored: SessionResponse | null = { ...initial };
  let tail: Promise<unknown> = Promise.resolve();
  const controller = createSessionController({ baseUrl: 'https://example.test', fetch: request,
    read: () => stored, write: value => { stored = value; },
    exclusive: operation => { const next = tail.then(operation); tail = next.catch(() => {}); return next; },
  });
  return { controller, read: () => stored };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('explicit browser registration verifies actor and business and retains the backend-issued series', async () => {
  const businessId = '01900000-0000-7000-8000-000000000002', userId = '01900000-0000-7000-8000-000000000001', deviceId = '01900000-0000-7000-8000-000000000003';
  let stored: SessionResponse | null = { ...initial, businessId };
  let switches = 0;
  const controller = createSessionController({ baseUrl: 'https://test.local', read: () => stored, write: value => { stored = value; }, exclusive: operation => operation(), platform: 'web',
    fetch: async (url, init) => {
      if (String(url).endsWith('/account/me')) return json({ userId, businessId, role: 'owner', deviceId: null });
      switches++;
      const input = JSON.parse(String(init?.body));
      assert.equal(input.deviceId, deviceId); assert.equal(input.businessId, businessId);
      return json({ ...stored!, deviceId, counterCode: 'C12' });
    },
  });
  await assert.rejects(controller.registerBusinessDevice(businessId, businessId, { deviceId }), /changed/);
  await assert.rejects(controller.registerBusinessDevice(userId, userId, { deviceId }), /changed/);
  assert.equal(switches, 0);
  await controller.registerBusinessDevice(userId, businessId, { deviceId });
  assert.equal(switches, 1); assert.equal(stored?.counterCode, 'C12');
});

test('tenant operations verify selected business and actor before invoking a client command', async () => {
  const businessId='01900000-0000-7000-8000-000000000002', actor='01900000-0000-7000-8000-000000000001';
  let requests=0, writes=0;
  const controller=createSessionController({baseUrl:'https://test.local',read:()=>({...initial,businessId}),write:()=>{},exclusive:async operation=>operation(),fetch:async()=>{requests++;return json({userId:actor,businessId,role:'owner',deviceId:null})}});
  await assert.rejects(controller.withBusiness(actor,actor,async()=>{writes++}),/changed/);assert.equal(requests,0);
  await assert.rejects(controller.withBusiness(businessId,businessId,async()=>{writes++}),/changed/);assert.equal(writes,0);
  await controller.withBusiness(actor,businessId,async()=>{writes++});assert.equal(writes,1);
});

test('restore rotates once and persists full session metadata', async () => {
  let rotations = 0;
  const state = fixture(async (url, init) => {
    if (String(url).endsWith('/auth/refresh')) { rotations++; return json({ ...initial, accessToken: 'new', refreshToken: 'refresh-token-long-enough-new', expiresIn: 7200 }); }
    if (new Headers(init?.headers).get('authorization') === 'Bearer old') return json({ error: { code: 'unauthorized' } }, 401);
    return json({ userId: '01900000-0000-7000-8000-000000000001', businessId: null, role: null, deviceId: null });
  });
  await Promise.all([state.controller.restore(), state.controller.restore()]);
  assert.equal(rotations, 1);
  assert.equal(state.read()?.expiresIn, 7200);
});

test('logout waits for refresh and uses rotated token; queued restore cannot revive session', async () => {
  let logoutToken = '';
  const state = fixture(async (url, init) => {
    if (String(url).endsWith('/auth/refresh')) return json({ ...initial, accessToken: 'new', refreshToken: 'refresh-token-long-enough-new' });
    if (String(url).endsWith('/auth/logout')) { logoutToken = JSON.parse(String(init?.body)).refreshToken; return new Response(null, { status: 204 }); }
    if (new Headers(init?.headers).get('authorization') === 'Bearer old') return json({ error: { code: 'unauthorized' } }, 401);
    return json({ userId: '01900000-0000-7000-8000-000000000001', businessId: null, role: null, deviceId: null });
  });
  await Promise.all([state.controller.restore(), state.controller.logout()]);
  assert.equal(logoutToken, 'refresh-token-long-enough-new');
  assert.equal(await state.controller.restore(), null);
});

test('temporary restore failure retains credentials; failed logout clears local session', async () => {
  const state = fixture(async () => { throw new Error('offline'); });
  await assert.rejects(state.controller.restore(), /offline/);
  assert.equal(state.read()?.accessToken, 'old');
  await assert.rejects(state.controller.logout(), /offline/);
  assert.equal(state.read(), null);
});

test('created membership survives restore even when the subsequent switch fails', async () => {
  const id = '01900000-0000-7000-8000-000000000001';
  const state = fixture(async (url, init) => {
    if (String(url).endsWith('/account/businesses')) {
      assert.equal(Object.hasOwn(JSON.parse(String(init?.body)), 'stateCode'), false);
      return json({ business: { id, name: 'Created shop', role: 'owner' } }, 201);
    }
    if (String(url).endsWith('/auth/switch-business')) throw new Error('offline');
    return json({ userId: '01900000-0000-7000-8000-000000000002', businessId: null, role: null, deviceId: null });
  });
  await state.controller.createBusiness({ id, name: 'Created shop' });
  await assert.rejects(state.controller.switchBusiness(id), /offline/);
  assert.deepEqual((await state.controller.restore())?.session.businesses, [{ id, name: 'Created shop', role: 'owner' }]);
});

test('conflicting edited retry is rejected; explicit reload recovers a lost create response', async () => {
  const id = '01900000-0000-7000-8000-000000000001';
  let created = false;
  const state = fixture(async url => {
    if (String(url).endsWith('/account/businesses')) {
      if (created) return json({ error: { code: 'conflict', message: 'Business already exists' } }, 409);
      created = true; throw new Error('response lost');
    }
    if (String(url).endsWith('/auth/refresh')) return json({ ...initial, accessToken: 'recovered', refreshToken: 'recovered-refresh-token-long-enough', businessId: id, businesses: [{ id, name: 'Original', role: 'owner' }] });
    throw new Error('unexpected request');
  });
  await assert.rejects(state.controller.createBusiness({ id, name: 'Original', stateCode: 29 }), /response lost/);
  await assert.rejects(state.controller.createBusiness({ id, name: 'Edited', stateCode: 27 }), error => error instanceof Error && 'status' in error && error.status === 409);
  assert.equal(state.read()?.accessToken, 'old');
  await state.controller.reloadBusinesses();
  assert.deepEqual(state.read()?.businesses, [{ id, name: 'Original', role: 'owner' }]);
});

test('portable controller takes its platform from the consumer instead of assuming web', async () => {
  const bodies: Record<string, unknown>[] = [];
  let stored: SessionResponse | null = { ...initial };
  const controller = createSessionController({ baseUrl: 'https://example.test', read: () => stored, write: value => { stored = value; }, exclusive: operation => operation(), platform: 'windows',
    fetch: async (_url, init) => { bodies.push(JSON.parse(String(init?.body))); return json(initial); },
  });
  await controller.verifyOtp('+919876543210', '123456');
  await controller.switchBusiness('01900000-0000-7000-8000-000000000001');
  assert.deepEqual(bodies.map(body => body.platform), ['windows', 'windows']);
});
