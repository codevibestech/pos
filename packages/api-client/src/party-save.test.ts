import test from 'node:test';
import assert from 'node:assert/strict';
import { createPartySave } from './party-save.ts';
import { createApiClient } from './index.ts';
import { createPartySchema, partySchema } from '@pos/contracts';
const id = '01900000-0000-7000-8000-000000000001';
const mutationId = '01900000-0000-7000-8000-000000000002';
const profile = createPartySchema.parse({ id, mutationId, name: 'Synthetic party' });
const { mutationId: _, ...values } = profile;
const saved = partySchema.parse({ ...values, businessId: id, version: 1, createdAt: '2026-11-06T00:00:00Z', updatedAt: '2026-11-06T00:00:00Z', archivedAt: null, openingEntry: null });
test('bank retry preserves the committed party and exact bank command', async () => {
  const calls: {path: string; body: unknown}[] = [];
  let fail = true;
  const client = createApiClient({ baseUrl: 'https://test.local', tokens: { getAccessToken: async () => 'test', getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {} }, fetch: async (url, init) => {
    const path = new URL(String(url)).pathname; calls.push({path,body:JSON.parse(String(init?.body))});
    if (path.endsWith('/bank-details')) {
      if (fail) { fail = false; throw new Error('response lost'); }
      return new Response(JSON.stringify({partyId:id,version:2,hasBankDetails:true}),{status:200});
    }
    return new Response(JSON.stringify({party:saved}),{status:201});
  } });
  const command = createPartySave({profile,bankChanged:true,bank:{accountNumber:'123456789',confirmAccountNumber:'123456789'},bankMutationId:mutationId});
  await assert.rejects(command.save(client), /Party profile saved/);
  const result = await command.save(client); await command.save(client);
  assert.equal(result.party.version, 1);
  assert.equal(result.bankChanged, true);
  assert.equal(calls.length,3); assert.equal(calls[0]?.path,'/parties'); assert.deepEqual(calls[1],calls[2]);
});

test('an existing party opening retry replays the command before saving the profile', async () => {
  const openingEntry = { id: mutationId, amountPaise: -1234, asOfDate: '2026-11-10' };
  const opened = { ...saved, version: 2, openingEntry: {
    ...openingEntry, partyId: id, businessId: id, createdByUserId: id, createdAt: saved.createdAt,
  } };
  const calls: { path: string; body: { baseVersion: number } }[] = [];
  const client = createApiClient({
    baseUrl: 'https://test.local',
    tokens: { getAccessToken: async () => 'test', getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {} },
    fetch: async (url, init) => {
      const path = new URL(String(url)).pathname;
      calls.push({ path, body: JSON.parse(String(init?.body)) });
      if (calls.length === 1) throw new Error('response lost');
      return Response.json({ party: opened });
    },
  });
  const command = createPartySave({
    profile: { ...profile, openingEntry }, existing: saved,
    openingMutationId: mutationId, bankChanged: false, bank: null, bankMutationId: mutationId,
  });
  await assert.rejects(command.save(client));
  const result = await command.save(client);
  assert.equal(result.openingChanged, true);
  assert.equal(calls[0]?.path, `/parties/${id}/opening-entry`);
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[2]?.body.baseVersion, 2);
});

test('plain profile edits return the confirmed snapshot without financial refresh flags', async () => {
  let calls = 0;
  const updated = { ...saved, name: 'Updated party', version: 2 };
  const command = createPartySave({ profile: { ...profile, name: updated.name }, existing: saved, bankChanged: false, bank: null, bankMutationId: mutationId });
  const client = createApiClient({ baseUrl: 'https://test.local', tokens: {
    getAccessToken: async () => 'test', getRefreshToken: async () => null, saveTokens: async () => {}, clearTokens: async () => {},
  }, fetch: async () => { calls++; return Response.json({ party: updated }); } });
  assert.deepEqual(await command.save(client), { party: updated, bankChanged: false, openingChanged: false });
  assert.deepEqual(await command.save(client), { party: updated, bankChanged: false, openingChanged: false });
  assert.equal(calls, 1);
});
