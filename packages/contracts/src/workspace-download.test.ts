import { test } from 'node:test';
import assert from 'node:assert/strict';
import { downloadDatasetsForCapabilities, downloadDatasetsForEvents, downloadManifestSchema, downloadPageSchema } from './workspace-download.ts';

test('workspace invalidations refresh their dependent facts/private data and unknown producers conservatively refresh everything', () => {
  assert.deepEqual(new Set(downloadDatasetsForEvents(['party', 'party-category'])), new Set(['party', 'party-bank', 'ledger', 'party-category']));
  assert.ok(downloadDatasetsForEvents(['invoice-revision']).includes('stock'));
  assert.ok(downloadDatasetsForEvents(['payment-allocation']).includes('transaction-cancellation'));
  assert.deepEqual(downloadDatasetsForEvents(['future-producer']), downloadDatasetsForCapabilities());
  assert.deepEqual(downloadDatasetsForEvents([]), []);
});
test('workspace page progress and incompatible bootstrap schemas fail validation', () => {
  const id = '01900000-0000-7000-8000-000000000001';
  assert.equal(downloadPageSchema.safeParse({ downloadId: id, offset: 0, entries: [], nextOffset: 200 }).success, false);
  const manifest = { id, baseCursor: null, formatVersion: 1, userId: id, businessId: id, deviceId: id, role: 'owner', membershipSessionVersion: 1,
    mode: 'bootstrap', headSeq: 0, datasets: [], rowCount: 0, createdAt: '2026-12-07T00:00:00.000Z', expiresAt: '2026-12-08T00:00:00.000Z' };
  assert.equal(downloadManifestSchema.safeParse(manifest).success, false);
  assert.equal(downloadManifestSchema.safeParse({ ...manifest, datasets: downloadDatasetsForCapabilities() }).success, true);
  assert.equal(downloadManifestSchema.safeParse({ ...manifest, datasets: downloadDatasetsForCapabilities(), formatVersion: 2 }).success, false);
});
