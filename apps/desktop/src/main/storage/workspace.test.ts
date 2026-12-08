import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import Database from 'better-sqlite3';
import { localRecordSchema, localSaveSchema, type AccountContext } from '@pos/contracts';
import { DesktopWorkspace, workspaceLocation } from './workspace.ts';
import { desktopMigrations } from './migrations.ts';
import { storageFailure } from './errors.ts';
import { runStorageRequest, type StorageAuthorization } from './requests.ts';

const scratch = resolve(fileURLToPath(new URL('../../../.scratch', import.meta.url)));
const userId = '0192c51e-a3ac-7000-8000-000000000001';
const businessId = '0192c51e-a3ac-7000-8000-000000000002';
const itemId = '0192c51e-a3ac-7000-8000-000000000003';
const partyId = '0192c51e-a3ac-7000-8000-000000000004';
const key = randomBytes(32);
const protection = {
  encrypt(value: string) {
    const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', key, iv);
    return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  },
  decrypt(value: Buffer) {
    const decipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12));
    decipher.setAuthTag(value.subarray(-16));
    return Buffer.concat([decipher.update(value.subarray(12, -16)), decipher.final()]).toString('utf8');
  },
};

function fixture(t: TestContext) {
  mkdirSync(scratch, { recursive: true });
  const directory = mkdtempSync(join(scratch, 'storage-'));
  t.after(() => { assert.ok(directory.startsWith(scratch + '\\') || directory.startsWith(scratch + '/')); rmSync(directory, { recursive: true, force: true }); });
  return { directory, baseUrl: 'https://pos.example/api', scope: { userId, businessId }, protection };
}

function intent(mutationId = randomUUID()) {
  return localSaveSchema.parse({ command: { mutationId, operation: 'stock.adjust', resourceId: itemId,
    payload: { mutationId, itemId, godownId: 'main', qtyMilli: -1250, date: '2026-12-07' } },
    stock: [{ id: randomUUID(), itemId, godownId: 'main', qtyMilli: -1250, date: '2026-12-07', reason: 'adjustment', refId: mutationId, note: null, createdAt: '2026-12-07T00:00:00.000Z' }],
    ledger: [{ id: randomUUID(), partyId, amountPaise: -12345, date: '2026-12-07', kind: 'opening', source: 'party-opening', createdAt: '2026-12-07T00:00:00.000Z', referenceId: null, note: null }] });
}

function bankRecord() {
  return localRecordSchema.parse({ entity: 'party-bank', recordId: partyId, version: 1,
    value: { partyId, version: 1, details: { accountNumber: '123456789012', accountHolderName: 'Synthetic private holder', ifsc: null, bankName: null, branchName: null, upiId: null } } });
}

test('fresh schema uses WAL/FULL/foreign keys, exact integer facts, protected payloads and survives reopening', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open(options); const saved = intent();
  const connection = (store as unknown as { db: Database.Database }).db;
  assert.equal(connection.pragma('synchronous', { simple: true }), 2);
  assert.equal(connection.pragma('foreign_keys', { simple: true }), 1);
  store.putConfirmed(bankRecord()); store.commit(saved); store.commit(saved);
  const inspect = new Database(store.filename);
  assert.equal(inspect.pragma('journal_mode', { simple: true }), 'wal');
  assert.deepEqual(inspect.prepare('SELECT qty_milli, typeof(qty_milli) AS type FROM stock_facts').get(), { qty_milli: -1250, type: 'integer' });
  assert.deepEqual(inspect.prepare('SELECT amount_paise, typeof(amount_paise) AS type FROM ledger_facts').get(), { amount_paise: -12345, type: 'integer' });
  assert.throws(() => inspect.exec("UPDATE ledger_facts SET amount_paise=0"), /immutable/);
  assert.throws(() => inspect.exec('DELETE FROM stock_facts'), /immutable/);
  inspect.close();
  const filename = store.filename; store.close();
  assert.equal(readFileSync(filename).includes(Buffer.from('Synthetic private holder')), false);
  const reopened = await DesktopWorkspace.open(options);
  assert.deepEqual(reopened.pending(), [saved]); assert.deepEqual(reopened.readRecord('party-bank', partyId), bankRecord());
  assert.equal(reopened.status().pendingCount, 1); assert.equal(reopened.status().bootstrapComplete, false); reopened.close();
});

test('scope paths and encrypted records isolate environment, actor and tenant', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open(options); store.putConfirmed(bankRecord()); store.close();
  for (const other of [{ ...options, baseUrl: 'https://other.example/api' }, { ...options, scope: { userId: randomUUID(), businessId } }, { ...options, scope: { userId, businessId: randomUUID() } }]) {
    assert.notEqual(workspaceLocation(other).filename, workspaceLocation(options).filename);
    const empty = await DesktopWorkspace.open(other); assert.equal(empty.readRecord('party-bank', partyId), null); empty.close();
    await assert.rejects(DesktopWorkspace.open(other, desktopMigrations, workspaceLocation(options).filename), /another API environment/);
  }
  const target = await DesktopWorkspace.open({ ...options, scope: { userId, businessId: randomUUID() } });
  const sourceDb = new Database(store.filename); const targetDb = new Database(target.filename);
  const row = sourceDb.prepare('SELECT payload FROM records').get() as { payload: Buffer };
  targetDb.prepare('INSERT INTO records VALUES(?, ?, ?, ?)').run('party-bank', partyId, 1, row.payload);
  sourceDb.close(); targetDb.close();
  assert.throws(() => target.readRecord('party-bank', partyId), /workspace record/); target.close();
});

test('atomic local save rolls back failed dependencies/effects and rejects altered retries', async t => {
  const store = await DesktopWorkspace.open(fixture(t)); const saved = intent();
  const missing = structuredClone(saved); missing.command.dependsOn = [randomUUID()];
  assert.throws(() => store.commit(missing)); assert.equal(store.status().pendingCount, 0);
  const duplicate = structuredClone(saved); duplicate.stock.push(duplicate.stock[0]!);
  assert.throws(() => store.commit(duplicate)); assert.equal(store.status().pendingCount, 0);
  store.commit(saved);
  const changed = structuredClone(saved); changed.command.payload = { ...changed.command.payload, qtyMilli: -2000 };
  assert.throws(() => store.commit(changed), /another local save/);
  assert.deepEqual(store.pending(), [saved]); store.close();
});

test('an upgrade is transactional and keeps a database-aware pre-upgrade recovery copy', async t => {
  const options = fixture(t); let store = await DesktopWorkspace.open(options); const saved = intent(); store.commit(saved); store.close();
  await assert.rejects(DesktopWorkspace.open(options, [...desktopMigrations, { version: desktopMigrations.length + 1, sql: 'CREATE TABLE upgrade_probe(id INTEGER); INVALID SQL;' }]), /upgrade failed/);
  store = await DesktopWorkspace.open(options); assert.deepEqual(store.pending(), [saved]);
  const copies = readdirSync(join(store.filename, '..')).filter(value => value.startsWith('before-migration'));
  assert.equal(copies.length, 1); store.close();
  const upgraded = await DesktopWorkspace.open(options, [...desktopMigrations, { version: desktopMigrations.length + 1, sql: 'CREATE TABLE upgrade_probe(id INTEGER) STRICT;' }]);
  assert.equal(upgraded.status().schemaVersion, desktopMigrations.length + 1); assert.deepEqual(upgraded.pending(), [saved]); upgraded.close();
  await assert.rejects(DesktopWorkspace.open(options), /newer POS version/);
});

test('backup includes WAL commits and restore keeps pending commands and the original database', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open(options); const saved = intent();
  store.commit(saved); store.putConfirmed(bankRecord()); const backup = join(options.directory, 'recovery.pos-recovery');
  await store.backup(backup);
  await assert.rejects(store.backup(backup), /new backup filename/);
  await assert.rejects(store.restore(backup), /pending work/); store.close();
  const restoredOptions = { ...options, directory: join(options.directory, 'reinstalled') };
  const restored = await DesktopWorkspace.open(restoredOptions); await restored.restore(backup);
  assert.deepEqual(restored.pending(), [saved]); assert.deepEqual(restored.readRecord('party-bank', partyId), bankRecord());
  assert.equal(restored.status().requiresOnlineValidation, true); assert.equal(restored.status().bootstrapComplete, false);
  assert.ok(readdirSync(join(restored.filename, '..')).some(value => value.startsWith('before-restore'))); restored.close();
});

test('wrong scope, corrupt and structurally altered recovery files never replace current records', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open(options); store.putConfirmed(bankRecord());
  const corrupt = join(options.directory, 'bad.sqlite'); writeFileSync(corrupt, 'not sqlite');
  await assert.rejects(store.restore(corrupt)); assert.deepEqual(store.readRecord('party-bank', partyId), bankRecord());
  const other = await DesktopWorkspace.open({ ...options, scope: { userId, businessId: randomUUID() } });
  await assert.rejects(store.restore(other.filename), /another API environment/); other.close();
  const backup = join(options.directory, 'altered.sqlite'); await store.backup(backup);
  const changed = new Database(backup); changed.exec('DROP TRIGGER immutable_stock_delete'); changed.close();
  await assert.rejects(store.restore(backup), /unexpected database schema/);
  assert.deepEqual(store.readRecord('party-bank', partyId), bankRecord()); store.close();
});

test('storage-full during local commit rolls back commands and returns a safe retryable error', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open({ ...options, protection: { ...protection, encrypt() { throw Object.assign(new Error('private system path'), { code: 'SQLITE_FULL' }); } } });
  assert.throws(() => store.commit(intent()), error => storageFailure(error).code === 'storage_full');
  assert.equal(store.status().pendingCount, 0); store.close();
  assert.equal(storageFailure({ code: 'ENOSPC' }).code, 'storage_full');
  assert.equal(storageFailure({ code: 'SQLITE_BUSY' }).code, 'storage_busy');
  assert.equal(storageFailure({ status: 403 }).code, 'forbidden');
});

test('actual SQLite page exhaustion rolls back the entire local transaction', async t => {
  const store = await DesktopWorkspace.open(fixture(t));
  const connection = (store as unknown as { db: Database.Database }).db;
  connection.pragma(`max_page_count = ${connection.pragma('page_count', { simple: true })}`);
  const saved = intent(); saved.ledger[0]!.note = 'Synthetic disk exhaustion'.repeat(20000);
  assert.throws(() => store.commit(saved), error => storageFailure(error).code === 'storage_full');
  assert.equal(store.status().pendingCount, 0);
  assert.deepEqual(connection.prepare('SELECT count(*) AS count FROM stock_facts').get(), { count: 0 });
  store.close();
});

test('recovery rejects missing pending effects without replacing local records', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open(options); const saved = intent();
  store.commit(saved); const backup = join(options.directory, 'missing.sqlite'); await store.backup(backup); store.close();
  const changed = new Database(backup); changed.exec('DELETE FROM pending_records');
  // Keep the schema intact while removing a queued effect, as a damaged export might.
  changed.exec('DROP TRIGGER immutable_stock_delete; DELETE FROM stock_facts;');
  changed.exec(desktopMigrations[0].sql.slice(desktopMigrations[0].sql.indexOf('CREATE TRIGGER immutable_stock_delete'), desktopMigrations[0].sql.indexOf('CREATE TRIGGER immutable_ledger_update')));
  changed.close();
  const target = await DesktopWorkspace.open({ ...options, directory: join(options.directory, 'target') });
  target.putConfirmed(bankRecord());
  await assert.rejects(target.restore(backup), /missing command effects/);
  assert.deepEqual(target.readRecord('party-bank', partyId), bankRecord()); target.close();
});

test('interrupted database replacement recovers the original on the next process open', async t => {
  const options = fixture(t); const store = await DesktopWorkspace.open(options); const saved = intent(); store.commit(saved); store.close();
  const original = `before-restore-${randomUUID()}.sqlite`; const stage = `restore-${randomUUID()}.sqlite`;
  writeFileSync(join(store.filename, '..', 'restore-state.json'), JSON.stringify({ original, stage }));
  renameSync(store.filename, join(store.filename, '..', original));
  const recovered = await DesktopWorkspace.open(options); assert.deepEqual(recovered.pending(), [saved]); recovered.close();
});

test('validated storage requests enforce live identity/owner and never accept SQL, paths or local writes', async t => {
  const options = fixture(t); const identity = { userId, businessId, role: 'staff' } as AccountContext;
  const authorize: StorageAuthorization = (_scope, work) => work(identity);
  let opened = 0;
  const open = async () => { opened++; return DesktopWorkspace.open(options); };
  const select = async () => undefined;
  for (const input of [{ operation: 'sql', scope: options.scope }, { operation: 'backup', scope: options.scope, path: 'C:\\secret' }, { operation: 'commit', scope: options.scope, data: intent() }])
    assert.deepEqual(await runStorageRequest(input, authorize, open, select), { ok: false, code: 'invalid_request', message: 'Invalid local storage request.' });
  for (const operation of ['backup', 'restore', 'exportRecovery'])
    assert.equal((await runStorageRequest({ operation, scope: options.scope }, authorize, open, select)).ok, false);
  assert.equal((await runStorageRequest({ operation: 'readRecord', scope: options.scope, entity: 'party-bank', recordId: partyId }, authorize, open, select)).ok, false);
  assert.equal(opened, 0);
  assert.equal((await runStorageRequest({ operation: 'status', scope: { userId, businessId: randomUUID() } }, authorize, open, select)).ok, false);
  assert.equal((await runStorageRequest({ operation: 'status', scope: options.scope }, authorize, open, select)).ok, true);
});

test('a committed command survives abrupt process exit without a SQLite close/checkpoint', async t => {
  const options = fixture(t); const saved = intent();
  const moduleUrl = new URL('./workspace.ts', import.meta.url).href;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { DesktopWorkspace } from ${JSON.stringify(moduleUrl)};
    const options = JSON.parse(process.argv[1]);
    options.protection = {encrypt: value => Buffer.from(value), decrypt: value => value.toString()};
    const store = await DesktopWorkspace.open(options);
    store.commit(JSON.parse(process.argv[2]));
    process.exit(0);
  `, JSON.stringify({ directory: options.directory, baseUrl: options.baseUrl, scope: options.scope }), JSON.stringify(saved)], { encoding: 'utf8', windowsHide: true });
  assert.equal(child.status, 0, child.stderr);
  const store = await DesktopWorkspace.open({ ...options, protection: { encrypt: value => Buffer.from(value), decrypt: value => value.toString() } });
  assert.deepEqual(store.pending(), [saved]); store.close();
});

test('a process crash before the outer commit cannot leave a partial command or financial effects', async t => {
  const options = { ...fixture(t), protection: { encrypt: (value: string) => Buffer.from(value), decrypt: (value: Buffer) => value.toString() } };
  const retained = intent(), interrupted = intent();
  const original = await DesktopWorkspace.open(options); original.commit(retained); original.close();
  const moduleUrl = new URL('./workspace.ts', import.meta.url).href;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import { DesktopWorkspace } from ${JSON.stringify(moduleUrl)};
    const options = JSON.parse(process.argv[1]);
    options.protection = {encrypt: value => Buffer.from(value), decrypt: value => value.toString()};
    const store = await DesktopWorkspace.open(options);
    store.localTransaction(() => { store.commit(JSON.parse(process.argv[2])); process.exit(73); });
  `, JSON.stringify({ directory: options.directory, baseUrl: options.baseUrl, scope: options.scope }), JSON.stringify(interrupted)], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
  assert.equal(child.status, 73, child.stderr);
  const recovered = await DesktopWorkspace.open(options);
  try {
    assert.deepEqual(recovered.pending(), [retained]);
    const connection = (recovered as unknown as { db: Database.Database }).db;
    assert.deepEqual(connection.prepare('SELECT id FROM stock_facts').all(), retained.stock.map(row => ({ id: row.id })));
    assert.deepEqual(connection.prepare('SELECT id FROM ledger_facts').all(), retained.ledger.map(row => ({ id: row.id })));
    recovered.commit(interrupted);
    assert.deepEqual(recovered.pending(), [retained, interrupted]);
  } finally { recovered.close(); }
});
