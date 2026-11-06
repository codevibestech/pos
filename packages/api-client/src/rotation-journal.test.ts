import test from 'node:test';
import assert from 'node:assert/strict';
import { createRotationJournal } from './rotation-journal.ts';
import { createSessionController } from './session.ts';
import type { SessionResponse } from '@pos/contracts';

const initial: SessionResponse = { accessToken: 'old', refreshToken: 'old-refresh-token-long-enough', expiresIn: 3600, businessId: null, businesses: [], deviceId: null, counterCode: null };
test('interrupted rotation fails closed without sending the consumed refresh token again', async () => {
  let marker: string | null = null;
  const journal = createRotationJournal(() => ({ getItem: () => marker, setItem: (_key, value) => { marker = value; }, removeItem: () => { marker = null; } }), 'rotation', async token => `digest:${token}`);
  await journal.begin(initial);
  let stored: SessionResponse | null = initial;
  let requests = 0;
  const controller = createSessionController({ baseUrl: 'https://example.test', read: () => stored, write: value => { stored = value; }, exclusive: operation => operation(), rotation: journal,
    fetch: async () => { requests++; throw new Error('must not send'); },
  });
  await assert.rejects(controller.restore(), /interrupted/);
  assert.equal(requests, 0); assert.equal(stored, null);
});
test('saved replacement token can recover a stale rotation marker', async () => {
  let marker: string | null = null;
  const journal = createRotationJournal(() => ({ getItem: () => marker, setItem: (_key, value) => { marker = value; }, removeItem: () => { marker = null; } }), 'rotation', async token => `digest:${token}`);
  await journal.begin(initial);
  await journal.assertReady({ ...initial, refreshToken: 'replacement-refresh-token' });
  assert.equal(marker, null);
});
