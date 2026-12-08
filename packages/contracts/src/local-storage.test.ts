import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localCommandSchema, localRecordSchema, localStorageRequestSchema } from './local-storage.ts';

const id = '0192c51e-a3ac-7000-8000-000000000001';
const resourceId = '0192c51e-a3ac-7000-8000-000000000002';
test('local commands reuse wire validation and bind immutable retry/target/dependency identities', () => {
  const command = { mutationId: id, resourceId, operation: 'stock.adjust', payload: { mutationId: id, itemId: resourceId, godownId: 'main', date: '2026-12-07', qtyMilli: 1250 } };
  assert.equal(localCommandSchema.parse(command).payload.mutationId, id);
  for (const input of [
    { ...command, operation: 'execute-sql' },
    { ...command, payload: { ...command.payload, qtyMilli: 1.5 } },
    { ...command, payload: { ...command.payload, mutationId: resourceId } },
    { ...command, payload: { ...command.payload, itemId: id } },
    { ...command, dependsOn: [id] },
    { ...command, dependsOn: [resourceId, resourceId] },
    { ...command, relatedId: id },
  ]) assert.equal(localCommandSchema.safeParse(input).success, false);
});
test('local record identity/version and strict IPC inputs cannot be substituted', () => {
  const record = { entity: 'godown', recordId: resourceId, version: 1, value: { id: resourceId, name: 'Synthetic', address: null, version: 1, archived: false } };
  assert.ok(localRecordSchema.safeParse(record).success);
  assert.equal(localRecordSchema.safeParse({ ...record, recordId: id }).success, false);
  assert.equal(localRecordSchema.safeParse({ ...record, version: 2 }).success, false);
  assert.equal(localStorageRequestSchema.safeParse({ operation: 'backup', scope: { userId: id, businessId: resourceId }, path: 'C:/private' }).success, false);
});

test('offline creates bind client-assigned category/godown IDs without accepting a substituted target', () => {
  for (const operation of ['godown.create', 'item-category.create']) {
    const command = { mutationId: id, operation, resourceId, payload: { mutationId: id, name: 'Synthetic location/category' } };
    const normalized = localCommandSchema.parse(command);
    assert.ok('id' in normalized.payload); assert.equal(normalized.payload.id, resourceId);
    assert.equal(localCommandSchema.safeParse({ ...command, payload: { ...command.payload, id } }).success, false);
  }
});
