import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { downloadWorkspace, ApiError, type WorkspaceDownloadTransport } from '@pos/api-client';
import { businessCatalogs, defaultItemSettingsValues, downloadDatasetsForCapabilities, downloadManifestSchema, downloadEntrySchema, type DownloadEntry, type DownloadManifest } from '@pos/contracts';
import { DesktopWorkspace } from './workspace.ts';
import { desktopMigrations } from './migrations.ts';

const userId = randomUUID(), businessId = randomUUID(), deviceId = randomUUID(), itemId = randomUUID();
const time = '2026-12-07T00:00:00.000Z';
const scratch = fileURLToPath(new URL('../../../.scratch/', import.meta.url));
function fixture(t: TestContext) {
  mkdirSync(scratch, { recursive: true }); const directory = mkdtempSync(join(scratch, 'download-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const options = { directory, baseUrl: 'https://download.test', scope: { userId, businessId }, protection: {
    encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString(),
  } };
  return { options, open: () => DesktopWorkspace.open(options) };
}
const record = (entity: string, id: string, version: number, value: unknown) => downloadEntrySchema.parse({ kind: 'record', record: { entity, recordId: id, version, value } });
function defaults(): DownloadEntry[] {
  return [record('business', businessId, 1, { id: businessId, name: 'Synthetic', phone: null, email: null, billingAddress: null, stateCode: 29,
    pincode: null, city: null, gstRegistered: null, gstin: null, panNumber: null, businessTypes: [], industryType: null, registrationType: null,
    customFields: [], version: 1, updatedAt: time, updatedByUserId: userId }), record('business-catalogs', businessId, 1, businessCatalogs),
    record('item-settings', businessId, 0, { businessId, version: 0, updatedAt: null, updatedByUserId: null, values: defaultItemSettingsValues() }),
    record('godown', 'main', 1, { id: 'main', name: 'Main Godown', address: null, version: 1, archived: false })];
}
function source(rows: DownloadEntry[], baseCursor: string | null = null, datasets = [...downloadDatasetsForCapabilities()], headSeq = 1) {
  let manifest: DownloadManifest;
  const requests: string[] = [];
  const api: WorkspaceDownloadTransport = {
    startDownload: async request => {
      requests.push(request.requestId);
      return manifest ??= downloadManifestSchema.parse({ id: request.requestId, baseCursor, formatVersion: 1, userId, businessId, deviceId,
        role: 'owner', membershipSessionVersion: 1, mode: baseCursor ? 'incremental' : 'bootstrap', headSeq, datasets,
        rowCount: rows.length, createdAt: time, expiresAt: '2026-12-08T00:00:00.000Z' });
    },
    downloadPage: async (id, offset) => ({ downloadId: id, offset, entries: rows.slice(offset, offset + 200), nextOffset: offset + 200 < rows.length ? offset + 200 : null }),
  };
  return { api, requests };
}
const stock = (id = randomUUID()) => downloadEntrySchema.parse({ kind: 'stock', value: { id, itemId, godownId: 'main', qtyMilli: 1000,
  reason: 'opening', refId: null, note: null, date: '2025-04-01', createdAt: time } });

test('legacy invoice enrichment adds item provenance once while original immutable fields stay protected', async t => {
  const f=fixture(t),id=randomUUID();
  const invoice={id,partyId:null,number:'LEGACY-SYNTHETIC',reversesId:null,issuedAt:null,createdAt:time};
  await run(f.open,source([...defaults(),record('legacy-invoice',id,1,invoice)]).api);
  let workspace=await f.open(); const cursor=workspace.downloadState().cursor!;workspace.close();
  const enriched=record('legacy-invoice',id,1,{...invoice,itemIds:[itemId]});
  await run(f.open,source([enriched],cursor,['legacy-invoice'],2).api);
  workspace=await f.open();const next=workspace.downloadState().cursor!;const retained=workspace.readRecord('legacy-invoice',id);workspace.close();
  assert.ok(retained && 'itemIds' in retained.value && retained.value.itemIds?.includes(itemId));
  await assert.rejects(run(f.open,source([record('legacy-invoice',id,1,{...invoice,number:'Changed original',itemIds:[itemId]})],next,['legacy-invoice'],3).api),/immutable/);
  workspace=await f.open();assert.equal(workspace.downloadState().cursor,next);assert.deepEqual(workspace.readRecord('legacy-invoice',id),retained);workspace.close();
});
async function run(open: ReturnType<typeof fixture>['open'], api: WorkspaceDownloadTransport, interrupt?: (store: DesktopWorkspace) => void) {
  await downloadWorkspace({ newId: randomUUID, step: async work => { const store = await open(); try { const result = await work(api, store); interrupt?.(store); return result; } finally { store.close(); } } });
}
test('interrupted pages resume across database reopen, publish only complete data and retain pending work and provenance', async t => {
  const f = fixture(t); const rows = [...defaults(), ...Array.from({ length: 210 }, () => stock())]; const remote = source(rows);
  let store = await f.open(); const mutationId = randomUUID(); const pending = { command: { mutationId, operation: 'stock.adjust', resourceId: itemId,
    payload: { mutationId, itemId, godownId: 'main', qtyMilli: -1000, date: '2026-12-07' } } };
  store.commit(pending); const retained = store.pending(); store.close();
  await assert.rejects(run(f.open, remote.api, current => { if (current.downloadState().pending?.received === 200) throw new Error('Simulated restart'); }), /restart/);
  store = await f.open(); assert.equal(store.status().bootstrapComplete, false); assert.equal(store.readRecord('business', businessId), null);
  assert.equal(store.downloadState().pending?.received, 200); assert.deepEqual(store.pending(), retained); store.close();
  await run(f.open, remote.api);
  store = await f.open(); assert.equal(store.status().bootstrapComplete, true); assert.ok(store.downloadState().cursor);
  assert.equal(store.readConfirmedFacts('stock').length, 210); assert.deepEqual(store.pending(), retained); assert.equal(remote.requests.length, 1); store.close();
});
test('crash after final page commits resumes publication without fetching an invalid trailing offset', async t => {
  const f = fixture(t); const remote = source(defaults());
  await assert.rejects(run(f.open, remote.api, current => { if (current.status().bootstrapComplete) throw new Error('after commit'); }), /after commit/);
  // Exercise the narrower crash window directly: final page durable, publication not yet started.
  const store = await f.open(); store.resetDownload(); const request = { requestId: randomUUID(), cursor: null, formatVersion: 1 as const };
  const second = source(defaults()); store.prepareDownload(request); const manifest = await second.api.startDownload(request);
  store.beginDownload(manifest); store.stageDownload(await second.api.downloadPage(manifest.id, 0)); store.close();
  await run(f.open, { ...second.api, downloadPage: async () => { throw new Error('Should not refetch the final page'); } });
  const reopened = await f.open(); assert.equal(reopened.status().bootstrapComplete, true); reopened.close();
});
test('dataset replacement removes stale confirmed records while retaining local overlays, and expired cursor resnapshot preserves commands', async t => {
  const f = fixture(t); const remote = source(defaults()); await run(f.open, remote.api);
  let store = await f.open(); const cursor = store.downloadState().cursor!; const id = randomUUID();
  store.putConfirmed({ entity: 'item-category', recordId: id, version: 1, value: { id, name: 'Removed remotely', version: 1, archived: false } });
  const mutationId = randomUUID(); store.commit({ command: { mutationId, operation: 'item-category.update', resourceId: id,
    payload: { mutationId, baseVersion: 1, name: 'Pending local name' } }, records: [{ entity: 'item-category', recordId: id, version: 2, value: { id, name: 'Pending local name', version: 2, archived: false } }] });
  const pending = store.pending(); store.close();
  await run(f.open, source([], cursor, ['item-category'], 2).api);
  store = await f.open(); assert.equal(store.readRecord('item-category', id), null); assert.deepEqual(store.pending(), pending); store.close();
  const resnapshot = source(defaults(), null, undefined, 3); let expired = false;
  await run(f.open, { ...resnapshot.api, startDownload: async request => {
    if (!expired) { expired = true; throw new ApiError(410, 'download_cursor_expired', 'Expired'); }
    assert.equal(request.cursor, null); return resnapshot.api.startDownload(request);
  } });
  store = await f.open(); assert.deepEqual(store.pending(), pending); assert.equal(store.status().bootstrapComplete, true); store.close();
});
test('publication failure rolls back cursor, records and bootstrap marker; changed or missing immutable facts fail closed', async t => {
  const f = fixture(t); const original = stock(); await run(f.open, source([...defaults(), original]).api);
  let store = await f.open(); const cursor = store.downloadState().cursor!; store.close();
  assert.equal(original.kind, 'stock'); if (original.kind !== 'stock') throw new Error();
  const changed = downloadEntrySchema.parse({ ...original, value: { ...original.value, qtyMilli: 2000 } });
  await assert.rejects(run(f.open, source([changed], cursor, ['stock'], 2).api), /immutable/);
  store = await f.open(); assert.equal(store.downloadState().cursor, cursor); assert.equal(store.readConfirmedFacts('stock')[0]?.kind, 'stock');
  store.resetDownload(); store.close();
  await assert.rejects(run(f.open, source(defaults(), null, undefined, 2).api), /missing retained history/);
  store = await f.open(); assert.equal(store.status().bootstrapComplete, false); assert.equal(store.readConfirmedFacts('stock').length, 1); store.close();
});
test('wrong scope, forbidden private dataset, missing defaults and unordered pages cannot complete bootstrap', async t => {
  const f = fixture(t); const remote = source(defaults()); const store = await f.open();
  const request = { requestId: randomUUID(), cursor: null, formatVersion: 1 as const }; store.prepareDownload(request);
  const manifest = await remote.api.startDownload(request);
  assert.throws(() => store.beginDownload({ ...manifest, businessId: randomUUID() }), /does not match/);
  store.beginDownload(manifest);
  assert.throws(() => store.stageDownload({ downloadId: manifest.id, offset: 200, entries: [], nextOffset: null }), /out of order/);
  assert.throws(() => store.finishDownload(), /every download page/);
  store.resetDownload(); store.close();
  await assert.rejects(run(f.open, source([]).api), /missing required defaults/);
  const reopened = await f.open(); reopened.resetDownload();
  const bankId = randomUUID();
  const privateRow = record('party-bank', bankId, 1, { partyId: bankId, version: 1, details: null });
  const memberSource = source([...defaults(), privateRow]); const memberRequest = { requestId: randomUUID(), cursor: null, formatVersion: 1 as const };
  reopened.prepareDownload(memberRequest); const memberManifest = { ...await memberSource.api.startDownload(memberRequest), role: 'staff' as const };
  reopened.beginDownload(memberManifest);
  assert.throws(() => reopened.stageDownload({ downloadId: memberManifest.id, offset: 0, entries: [...defaults(), privateRow], nextOffset: null }), /unauthorized dataset/);
  assert.equal(reopened.downloadState().pending?.received, 0); reopened.close();
});
test('migration 1 upgrades without losing commands, and recovery discards partial download authorization/progress', async t => {
  const f = fixture(t); const legacy = await DesktopWorkspace.open(f.options, desktopMigrations.slice(0, 1)); legacy.close();
  await run(f.open, source(defaults()).api);
  const store = await f.open(); const file = join(f.options.directory, 'recovery.sqlite'); await store.backup(file); await store.restore(file);
  assert.equal(store.downloadState().cursor, null); assert.equal(store.downloadState().pending, null); assert.equal(store.status().bootstrapComplete, false); store.close();
});

test('real disk exhaustion during page staging and a failed cursor commit preserve the retry position and confirmed data', async t => {
  const f = fixture(t); const entries = [...defaults(), ...Array.from({ length: 196 }, () => {
    const entry = stock(); if (entry.kind !== 'stock') throw new Error(); return { ...entry, value: { ...entry.value, note: 'x'.repeat(1000) } };
  })];
  const remote = source(entries); const store = await f.open(); const request = { requestId: randomUUID(), cursor: null, formatVersion: 1 as const };
  store.prepareDownload(request); const manifest = await remote.api.startDownload(request); store.beginDownload(manifest);
  const connection = (store as unknown as { db: Database.Database }).db;
  connection.pragma(`max_page_count=${connection.pragma('page_count', { simple: true })}`);
  const page = await remote.api.downloadPage(manifest.id, 0);
  assert.throws(() => store.stageDownload(page), (error: unknown) => error instanceof Error && 'code' in error && error.code === 'SQLITE_FULL');
  assert.equal(store.downloadState().pending?.received, 0); assert.equal(store.downloadState().cursor, null);
  connection.pragma('max_page_count=100000'); store.stageDownload(page);
  connection.exec("CREATE TRIGGER fail_download_cursor BEFORE UPDATE ON download_state WHEN NEW.cursor IS NOT OLD.cursor BEGIN SELECT RAISE(ABORT,'simulated cursor commit failure'); END;");
  assert.throws(() => store.finishDownload(), /cursor commit failure/);
  assert.equal(store.readRecord('business', businessId), null); assert.equal(store.readConfirmedFacts('stock').length, 0);
  assert.equal(store.downloadState().pending?.received, 200); assert.equal(store.downloadState().cursor, null); assert.equal(store.status().bootstrapComplete, false);
  connection.exec('DROP TRIGGER fail_download_cursor'); store.close();
  await run(f.open, { ...remote.api, downloadPage: async () => { throw new Error('Final staged page must not be fetched again'); } });
  const reopened = await f.open(); assert.equal(reopened.status().bootstrapComplete, true); assert.equal(reopened.readConfirmedFacts('stock').length, 196); reopened.close();
});
test('staff-v1 download stores owner staff, attendance days and settings; local day saves show as pending', async t => {
  const f = fixture(t), staffId = randomUUID();
  const member = { id: staffId, name: 'Synthetic staff', staffType: 'Staff', phone: '+919000000001', status: 'active', enrolledOn: '2026-12-01',
    inactiveOn: null, source: 'manual', pay: null, version: 2 };
  const day = { staffId, date: '2026-12-05', code: 'P', checkIn: null, checkOut: null, overtimeMinutes: 0, overtime: null, version: 1 };
  const rows = [...defaults(), record('staff', staffId, 2, member), record('staff-attendance', `${staffId}/2026-12-05`, 1, day),
    record('staff-settings', businessId, 0, { version: 0, settings: { presentDefault: false, shiftMinutes: 480, weeklyOff: [0] } })];
  const staffSource = (role: 'owner' | 'staff') => {
    let manifest: DownloadManifest;
    const api: WorkspaceDownloadTransport = {
      startDownload: async request => manifest ??= downloadManifestSchema.parse({ id: request.requestId, baseCursor: null, formatVersion: 1,
        userId, businessId, deviceId, role, membershipSessionVersion: 1, mode: 'bootstrap', headSeq: 1,
        datasets: downloadDatasetsForCapabilities(false, true), rowCount: rows.length, createdAt: time, expiresAt: '2026-12-08T00:00:00.000Z', includeStaff: true }),
      downloadPage: async (id, offset) => ({ downloadId: id, offset, entries: rows.slice(offset), nextOffset: null }),
    };
    return api;
  };
  const download = (api: WorkspaceDownloadTransport) => downloadWorkspace({ newId: randomUUID, includeStaff: true, step: async work => {
    const store = await f.open(); try { return await work(api, store); } finally { store.close(); } } });
  // A non-owner capture must never carry payroll records.
  await assert.rejects(download(staffSource('staff')));
  let store = await f.open(); store.resetDownload(); store.close();
  await download(staffSource('owner'));
  store = await f.open();
  assert.equal(store.readRecord('staff-attendance', `${staffId}/2026-12-05`)?.version, 1);
  assert.equal(store.readRecord('staff', staffId)?.version, 2);
  const mutationId = randomUUID();
  store.commit({ command: { mutationId, operation: 'staff.attendance', resourceId: staffId,
    payload: { mutationId, baseVersion: 1, date: '2026-12-05', code: 'A', checkIn: null, checkOut: null, overtimeMinutes: 0 } },
    records: [(record('staff-attendance', `${staffId}/2026-12-05`, 2, { ...day, code: 'A', version: 2 }) as Extract<DownloadEntry, { kind: 'record' }>).record] });
  assert.equal(store.projectedRecord('staff-attendance', `${staffId}/2026-12-05`)?.version, 2);
  // The day's staff member is marked too, so a roster row can show its pending change.
  assert.ok(store.queueView().records.some(row => row.entity === 'staff' && row.recordId === staffId));
  assert.ok(store.queueView().records.some(row => row.entity === 'staff-attendance' && row.recordId === `${staffId}/2026-12-05`));
  store.close();
});
