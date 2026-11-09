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
  await command.save(client); await command.save(client);
  assert.equal(calls.length,3); assert.equal(calls[0]?.path,'/parties'); assert.deepEqual(calls[1],calls[2]);
});
