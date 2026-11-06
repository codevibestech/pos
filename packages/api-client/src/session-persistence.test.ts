import test from 'node:test';
import assert from 'node:assert/strict';
import { createSessionPersistence } from './session-persistence.ts';
import type { SessionResponse } from '@pos/contracts';

const session: SessionResponse = { accessToken: 'access', refreshToken: 'refresh', expiresIn: 3600,
  businessId: null, businesses: [], deviceId: null, counterCode: null };
test('persistence round-trips the entire envelope and removes corrupt data', () => {
  let value: string | null = null;
  const persistence = createSessionPersistence(() => ({ getItem: () => value, setItem: (_key, raw) => { value = raw; }, removeItem: () => { value = null; } }), 'session');
  persistence.write(session);
  assert.deepEqual(persistence.read(), session);
  value = 'invalid json';
  assert.equal(persistence.read(), null);
  assert.equal(value, null);
  persistence.write(null);
  assert.equal(persistence.read(), null);
});
test('storage getter, read, write and removal failures produce actionable errors', () => {
  const denied = () => { throw new Error('SecurityError'); };
  assert.throws(() => createSessionPersistence(denied, 'session').read(), /Allow site storage/);
  assert.throws(() => createSessionPersistence(denied, 'session').write(session), /Allow site storage/);
  const store = { getItem: denied, setItem: denied, removeItem: denied };
  assert.throws(() => createSessionPersistence(() => store, 'session').read(), /Allow site storage/);
  assert.throws(() => createSessionPersistence(() => store, 'session').write(session), /Allow site storage/);
  assert.throws(() => createSessionPersistence(() => store, 'session').write(null), /Allow site storage/);
  assert.throws(() => createSessionPersistence(() => ({ ...store, getItem: () => 'corrupt' }), 'session').read(), /Allow site storage/);
});
