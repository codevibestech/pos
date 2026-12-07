import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, openSync, closeSync, fsyncSync, renameSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { localRecordSchema, localSaveSchema, localLedgerFactSchema, stockMovementSchema, localStorageStatusSchema, localWorkspaceScopeSchema, offlineStoredEnrollmentSchema, startDownloadSchema, downloadStateSchema, downloadManifestSchema, downloadPageSchema, downloadEntrySchema, downloadEntryIdentity, DOWNLOAD_PAGE_SIZE, type DownloadEntry, type DownloadManifest, type DownloadPage, type DownloadProgress, type LocalRecord, type LocalSave, type LocalWorkspaceScope } from '@pos/contracts';
import { desktopMigrations } from './migrations.ts';
import { DesktopStorageError, storageFailure } from './errors.ts';

const applicationId = 0x504f5301;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
type Protection = { encrypt(value: string): Buffer; decrypt(value: Buffer): string };
type Options = { directory: string; baseUrl: string; scope: LocalWorkspaceScope; protection: Protection };
type Migration = { version: number; sql: string };
type PayloadRow = { payload: Buffer };

function flushFile(filename: string) {
  const fd = openSync(filename, 'r+');
  try { fsyncSync(fd); } finally { closeSync(fd); }
}

function recoverRestore(filename: string) {
  const marker = join(dirname(filename), 'restore-state.json');
  if (!existsSync(marker)) return;
  const state = JSON.parse(readFileSync(marker, 'utf8'));
  if (typeof state.original !== 'string' || typeof state.stage !== 'string' ||
      !/^before-restore-[0-9a-f-]+\.sqlite$/.test(state.original) || !/^restore-[0-9a-f-]+\.sqlite$/.test(state.stage))
    throw new DesktopStorageError('storage_unavailable', 'The interrupted restore requires recovery. Original files were retained.');
  const original = join(dirname(filename), state.original);
  if (!existsSync(filename)) {
    if (!existsSync(original)) throw new DesktopStorageError('storage_unavailable', 'The interrupted restore requires recovery. Original files were retained.');
    renameSync(original, filename);
  }
  // Either the original or the fully staged replacement is already in place.
  for (const path of [join(dirname(filename), state.stage), marker]) rmSync(path, { force: true });
}

export function workspaceLocation(options: Pick<Options, 'directory' | 'baseUrl' | 'scope'>) {
  const scope = localWorkspaceScopeSchema.parse(options.scope);
  const url = new URL(options.baseUrl);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    throw new DesktopStorageError('invalid_request', 'Invalid API environment.');
  const environment = hash(url.href.replace(/\/$/, ''));
  const partition = hash(`${scope.userId.toLowerCase()}:${scope.businessId.toLowerCase()}`).slice(0, 32);
  return { environment, scope, filename: join(options.directory, 'workspaces', environment.slice(0, 32), partition, 'workspace.sqlite') };
}

function configure(db: Database.Database) {
  db.pragma('trusted_schema = OFF');
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  // A save is acknowledged only after the WAL commit is flushed to stable storage.
  db.pragma('synchronous = FULL');
  db.pragma('busy_timeout = 5000');
}

function assertIdentity(db: Database.Database, location: ReturnType<typeof workspaceLocation>) {
  if (db.pragma('application_id', { simple: true }) !== applicationId)
    throw new DesktopStorageError('invalid_backup', 'This is not a POS workspace database.');
  const row = db.prepare('SELECT environment, user_id, business_id FROM workspace_identity WHERE singleton = 1').get() as { environment: string; user_id: string; business_id: string } | undefined;
  if (!row || row.environment !== location.environment || row.user_id !== location.scope.userId || row.business_id !== location.scope.businessId)
    throw new DesktopStorageError('forbidden', 'This workspace belongs to another API environment, account or business.');
}

async function snapshot(db: Database.Database, target: string) {
  if (existsSync(target)) throw new DesktopStorageError('conflict', 'Choose a new backup filename. Existing files are never overwritten.');
  const partial = join(dirname(target), `copy-${randomUUID()}.sqlite`);
  try {
    await db.backup(partial);
    flushFile(partial);
    if (existsSync(target)) throw new DesktopStorageError('conflict', 'The backup filename is already in use.');
    renameSync(partial, target);
  } catch (error) { throw storageFailure(error); }
  finally { rmSync(partial, { force: true }); }
}

/** Trusted-process repository. No SQL, filenames or mutation entry point is exposed to the renderer. */
export class DesktopWorkspace {
  private db: Database.Database;
  private readonly options: Options;
  private readonly location: ReturnType<typeof workspaceLocation>;
  readonly filename: string;

  private constructor(db: Database.Database, options: Options, location: ReturnType<typeof workspaceLocation>, filename: string) {
    this.db = db;
    this.options = options;
    this.location = location;
    this.filename = filename;
  }

  static async open(options: Options, migrations: readonly Migration[] = desktopMigrations, filename?: string) {
    const location = workspaceLocation(options);
    const target = filename ?? location.filename;
    let db: Database.Database | undefined;
    try {
      mkdirSync(dirname(target), { recursive: true });
      if (!filename) recoverRestore(target);
      db = new Database(target);
      db.pragma('trusted_schema = OFF');
      const current = db.pragma('user_version', { simple: true }) as number;
      const populated = (db.prepare("SELECT count(*) AS count FROM sqlite_master WHERE type='table'").get() as { count: number }).count > 0;
      if (populated) assertIdentity(db, location);
      else if (current !== 0) throw new DesktopStorageError('migration_failed', 'Local schema metadata is inconsistent. Original data was retained.');
      if (current > migrations.length)
        throw new DesktopStorageError('migration_failed', 'This workspace needs a newer POS version. Original data was retained.');
      configure(db);
      if (populated) {
        const history = db.prepare('SELECT version, checksum FROM schema_migrations ORDER BY version').all() as { version: number; checksum: string }[];
        if (history.length !== current || history.some((entry, index) => entry.version !== index + 1 || entry.checksum !== hash(migrations[index]?.sql ?? '')))
          throw new DesktopStorageError('migration_failed', 'Local migration history does not match this app. Original data was retained.');
      }
      if (current < migrations.length) {
        if (populated) await snapshot(db, join(dirname(target), `before-migration-${current}-${randomUUID()}.sqlite`));
        try {
          const connection = db;
          connection.transaction(() => {
            for (let index = current; index < migrations.length; index++) {
              const migration = migrations[index];
              if (!migration || migration.version !== index + 1) throw new Error('Migration order is invalid');
              connection.exec(migration.sql);
              if (index === 0) {
                connection.prepare('INSERT INTO workspace_identity VALUES(1, ?, ?, ?)').run(location.environment, location.scope.userId, location.scope.businessId);
                connection.pragma(`application_id = ${applicationId}`);
              }
              connection.prepare('INSERT INTO schema_migrations VALUES(?, ?)').run(migration.version, hash(migration.sql));
              connection.pragma(`user_version = ${migration.version}`);
            }
          }).immediate();
        } catch (error) {
          throw new DesktopStorageError('migration_failed', 'Local upgrade failed. The original data and pre-upgrade snapshot were retained for recovery.', error);
        }
      }
      return new DesktopWorkspace(db, options, location, target);
    } catch (error) {
      db?.close();
      throw storageFailure(error);
    }
  }

  private seal(binding: string, value: unknown) {
    return this.options.protection.encrypt(JSON.stringify({ scope: this.binding(), binding, value }));
  }

  private binding() { return hash(`${this.location.environment}:${this.location.scope.userId}:${this.location.scope.businessId}`); }

  private unseal(binding: string, payload: Buffer): unknown {
    const decoded = JSON.parse(this.options.protection.decrypt(payload));
    if (decoded.scope !== this.binding() || decoded.binding !== binding)
      throw new DesktopStorageError('forbidden', 'Encrypted data does not belong to this workspace record.');
    return decoded.value;
  }

  private checkRecord(input: unknown): LocalRecord {
    const record = localRecordSchema.parse(input);
    const value = record.value;
    if (('businessId' in value && value.businessId !== this.location.scope.businessId) ||
        ('transaction' in value && value.transaction.businessId !== this.location.scope.businessId) ||
        (['business', 'business-catalogs', 'item-settings'].includes(record.entity) && record.recordId !== this.location.scope.businessId))
      throw new DesktopStorageError('forbidden', 'The local record belongs to another business.');
    return record;
  }

  status() {
    const state = this.db.prepare('SELECT * FROM sync_state WHERE singleton = 1').get() as { bootstrap_complete: number; requires_online_validation: number };
    const count = (table: string, where = '') => (this.db.prepare(`SELECT count(*) AS count FROM ${table} ${where}`).get() as { count: number }).count;
    return localStorageStatusSchema.parse({ schemaVersion: this.db.pragma('user_version', { simple: true }),
      pendingCount: count('pending_commands', "WHERE status <> 'accepted'"), conflictCount: count('conflicts'),
      bootstrapComplete: Boolean(state.bootstrap_complete), requiresOnlineValidation: Boolean(state.requires_online_validation) });
  }

  readRecord(entity: LocalRecord['entity'], id: string): LocalRecord | null {
    const row = this.db.prepare('SELECT payload FROM records WHERE entity = ? AND record_id = ?').get(entity, id) as PayloadRow | undefined;
    return row ? this.checkRecord(this.unseal(`record:${entity}:${id}`, row.payload)) : null;
  }

  // Used by trusted hydration adapters; never accept confirmed state from a renderer.
  putConfirmed(input: unknown) {
    const record = this.checkRecord(input);
    this.db.transaction(() => {
      const existing = this.readRecord(record.entity, record.recordId);
      if (existing && (existing.version > record.version ||
          (existing.version === record.version && JSON.stringify(existing) !== JSON.stringify(record))))
        throw new DesktopStorageError('conflict', 'Confirmed record version is stale or inconsistent.');
      this.db.prepare(`INSERT INTO records VALUES(?, ?, ?, ?)
        ON CONFLICT(entity, record_id) DO UPDATE SET version=excluded.version, payload=excluded.payload`)
        .run(record.entity, record.recordId, record.version, this.seal(`record:${record.entity}:${record.recordId}`, record));
    }).immediate();
  }

  commit(input: unknown) {
    const save = localSaveSchema.parse(input);
    for (const record of save.records) this.checkRecord(record);
    const id = save.command.mutationId;
    const intentHash = hash(JSON.stringify(save));
    try {
      this.db.transaction(() => {
        const prior = this.db.prepare('SELECT intent_hash FROM pending_commands WHERE mutation_id = ?').get(id) as { intent_hash: string } | undefined;
        if (prior) {
          if (prior.intent_hash !== intentHash) throw new DesktopStorageError('conflict', 'The retry identity is already bound to another local save.');
          return;
        }
        this.db.prepare('INSERT INTO pending_commands(mutation_id, intent_hash, payload, created_at) VALUES(?, ?, ?, ?)')
          .run(id, intentHash, this.seal(`command:${id}`, save), new Date().toISOString());
        for (const dependency of save.command.dependsOn)
          this.db.prepare('INSERT INTO command_dependencies VALUES(?, ?)').run(id, dependency);
        for (const record of save.records)
          this.db.prepare('INSERT INTO pending_records VALUES(?, ?, ?, ?)')
            .run(id, record.entity, record.recordId, this.seal(`pending:${id}:${record.entity}:${record.recordId}`, record));
        for (const fact of save.stock)
          this.db.prepare('INSERT INTO stock_facts VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
            .run(fact.id, fact.itemId, fact.godownId, fact.qtyMilli, fact.date, fact.createdAt, id, this.seal(`stock:${fact.id}`, fact));
        for (const fact of save.ledger)
          this.db.prepare('INSERT INTO ledger_facts VALUES(?, ?, ?, ?, ?, ?, ?, ?)')
            .run(fact.id, fact.partyId, fact.amountPaise, fact.date, fact.createdAt, fact.source, id, this.seal(`ledger:${fact.id}`, fact));
      }).immediate();
    } catch (error) { throw storageFailure(error); }
  }

  pending(): LocalSave[] {
    return (this.db.prepare("SELECT mutation_id, payload FROM pending_commands WHERE status <> 'accepted' ORDER BY created_at, mutation_id").all() as (PayloadRow & { mutation_id: string })[])
      .map(row => localSaveSchema.parse(this.unseal(`command:${row.mutation_id}`, row.payload)));
  }

  saveEnrollment(deviceId: string, input: unknown) {
    const enrollment = offlineStoredEnrollmentSchema.parse(input);
    this.db.transaction(() => {
      this.db.prepare('INSERT INTO offline_grants VALUES(?, ?) ON CONFLICT(device_id) DO UPDATE SET payload=excluded.payload')
        .run(deviceId, this.seal(`grant:${deviceId}`, enrollment));
      this.db.exec('UPDATE sync_state SET requires_online_validation=0');
    }).immediate();
  }

  readEnrollment(deviceId: string) {
    const row = this.db.prepare('SELECT payload FROM offline_grants WHERE device_id=?').get(deviceId) as PayloadRow | undefined;
    return row ? offlineStoredEnrollmentSchema.parse(this.unseal(`grant:${deviceId}`, row.payload)) : null;
  }

  downloadState() {
    const row = this.db.prepare('SELECT cursor, pending FROM download_state WHERE singleton=1').get() as { cursor: string | null; pending: Buffer | null };
    return downloadStateSchema.parse({ cursor: row.cursor, pending: row.pending ? this.unseal('download-state', row.pending) : null });
  }

  private saveDownloadProgress(progress: DownloadProgress) {
    this.db.prepare('UPDATE download_state SET pending=? WHERE singleton=1').run(this.seal('download-state', progress));
  }

  prepareDownload(input: DownloadProgress['request']) {
    const request = startDownloadSchema.parse(input);
    this.db.transaction(() => {
      const state = this.downloadState();
      if (state.pending || request.cursor !== state.cursor) throw new DesktopStorageError('conflict', 'Another download is already in progress.');
      if (request.cursor === null) this.db.exec('UPDATE sync_state SET bootstrap_complete=0');
      this.saveDownloadProgress({ request, manifest: null, received: 0 });
    }).immediate();
  }

  beginDownload(input: DownloadManifest) {
    const manifest = downloadManifestSchema.parse(input); const progress = this.downloadState().pending;
    const { last_seq: lastSeq } = this.db.prepare('SELECT last_seq FROM sync_state WHERE singleton=1').get() as { last_seq: number };
    if (!progress || progress.manifest || manifest.id !== progress.request.requestId || manifest.baseCursor !== progress.request.cursor ||
        manifest.userId !== this.location.scope.userId || manifest.businessId !== this.location.scope.businessId || manifest.headSeq < lastSeq)
      throw new DesktopStorageError('forbidden', 'The download does not match this workspace or request.');
    this.saveDownloadProgress({ ...progress, manifest });
  }

  private checkDownloadEntry(entry: DownloadEntry, manifest: DownloadManifest) {
    const identity = downloadEntryIdentity(entry);
    if (!manifest.datasets.includes(identity.dataset) || (identity.dataset === 'party-bank' && manifest.role !== 'owner'))
      throw new DesktopStorageError('forbidden', 'The download contains an unauthorized dataset.');
    if (entry.kind === 'record') this.checkRecord(entry.record);
    return identity;
  }

  stageDownload(input: DownloadPage) {
    const page = downloadPageSchema.parse(input);
    this.db.transaction(() => {
      const progress = this.downloadState().pending; const manifest = progress?.manifest;
      if (!progress || !manifest || page.downloadId !== manifest.id) throw new DesktopStorageError('conflict', 'The download page belongs to another request.');
      const binding = `download:${manifest.id}:${page.offset}`;
      const previous = this.db.prepare('SELECT payload FROM download_pages WHERE offset=?').get(page.offset) as PayloadRow | undefined;
      if (previous) {
        if (JSON.stringify(this.unseal(binding, previous.payload)) !== JSON.stringify(page)) throw new DesktopStorageError('conflict', 'The repeated download page changed.');
        return;
      }
      const end = page.offset + page.entries.length;
      if (page.offset !== progress.received || page.entries.length !== Math.min(DOWNLOAD_PAGE_SIZE, manifest.rowCount - page.offset) ||
          page.nextOffset !== (end < manifest.rowCount ? end : null))
        throw new DesktopStorageError('conflict', 'The download page is missing or out of order.');
      for (const entry of page.entries) this.checkDownloadEntry(entry, manifest);
      this.db.prepare('INSERT INTO download_pages VALUES(?, ?)').run(page.offset, this.seal(binding, page));
      this.saveDownloadProgress({ ...progress, received: end });
    }).immediate();
  }

  readConfirmedFacts(kind: 'stock' | 'ledger') {
    return (this.db.prepare('SELECT * FROM confirmed_facts WHERE kind=? ORDER BY id').all(kind) as (PayloadRow & {
      id: string; item_id: string | null; godown_id: string | null; party_id: string | null; qty_milli: number | null; amount_paise: number | null; date: string; created_at: string;
    })[]).map(row => {
      const entry = downloadEntrySchema.parse(this.unseal(`confirmed:${kind}:${row.id}`, row.payload));
      if (entry.kind !== kind || entry.value.id !== row.id || entry.value.date !== row.date || entry.value.createdAt !== row.created_at ||
          (entry.kind === 'stock' && (entry.value.itemId !== row.item_id || entry.value.godownId !== row.godown_id || entry.value.qtyMilli !== row.qty_milli)) ||
          (entry.kind === 'ledger' && (entry.value.partyId !== row.party_id || entry.value.amountPaise !== row.amount_paise)))
        throw new DesktopStorageError('forbidden', 'Confirmed fact identity changed.');
      return entry;
    });
  }

  finishDownload() {
    this.db.transaction(() => {
      const progress = this.downloadState().pending; const manifest = progress?.manifest;
      if (!progress || !manifest || progress.received !== manifest.rowCount) throw new DesktopStorageError('conflict', 'Finish every download page first.');
      const pages = this.db.prepare('SELECT offset,payload FROM download_pages ORDER BY offset').all() as (PayloadRow & { offset: number })[];
      const seen = new Set<string>(); let count = 0;
      const immutable = new Map<string, string>();
      for (const entity of ['transaction', 'transaction-revision', 'transaction-cancellation', 'payment-allocation', 'legacy-invoice'] as const) if (manifest.datasets.includes(entity))
        for (const row of this.db.prepare('SELECT record_id FROM records WHERE entity=?').all(entity) as { record_id: string }[])
          immutable.set(`${entity}:${row.record_id}`, JSON.stringify(this.readRecord(entity, row.record_id)));
      const upsert = this.db.prepare('INSERT INTO records VALUES(?,?,?,?) ON CONFLICT(entity,record_id) DO UPDATE SET version=excluded.version,payload=excluded.payload');
      // Replace only confirmed datasets; pending overlays, commands, dependencies and effects stay untouched.
      for (const dataset of manifest.datasets) if (dataset !== 'stock' && dataset !== 'ledger') this.db.prepare('DELETE FROM records WHERE entity=?').run(dataset);
      for (const row of pages) {
        const page = downloadPageSchema.parse(this.unseal(`download:${manifest.id}:${row.offset}`, row.payload));
        if (page.offset !== count || page.downloadId !== manifest.id) throw new DesktopStorageError('conflict', 'Download pages are incomplete.');
        for (const entry of page.entries) {
          const { dataset, id } = this.checkDownloadEntry(entry, manifest); const key = `${dataset}:${id}`;
          if (seen.has(key)) throw new DesktopStorageError('conflict', 'Duplicate server record in download.');
          seen.add(key);
          if (entry.kind === 'record') {
            const record = entry.record;
            if (immutable.has(key) && immutable.get(key) !== JSON.stringify(record)) throw new DesktopStorageError('conflict', 'An immutable server document changed. Existing data was retained.');
            upsert.run(record.entity, record.recordId, record.version, this.seal(`record:${record.entity}:${record.recordId}`, record));
          } else {
            const binding = `confirmed:${entry.kind}:${id}`;
            const old = this.db.prepare('SELECT payload FROM confirmed_facts WHERE kind=? AND id=?').get(entry.kind, id) as PayloadRow | undefined;
            if (old && JSON.stringify(this.unseal(binding, old.payload)) !== JSON.stringify(entry)) throw new DesktopStorageError('conflict', 'An immutable server fact changed. Existing data was retained.');
            if (!old) this.db.prepare('INSERT INTO confirmed_facts VALUES(?,?,?,?,?,?,?,?,?,?)').run(entry.kind, id,
              entry.kind === 'stock' ? entry.value.itemId : null, entry.kind === 'stock' ? entry.value.godownId : null,
              entry.kind === 'ledger' ? entry.value.partyId : null, entry.kind === 'stock' ? entry.value.qtyMilli : null,
              entry.kind === 'ledger' ? entry.value.amountPaise : null, entry.value.date, entry.value.createdAt, this.seal(binding, entry));
          }
          count++;
        }
      }
      if (count !== manifest.rowCount || pages.length === 0) throw new DesktopStorageError('conflict', 'Download pages are incomplete.');
      for (const key of immutable.keys()) if (!seen.has(key)) throw new DesktopStorageError('conflict', 'The server snapshot is missing retained documents. Existing data was retained.');
      for (const [entity, id] of [['business', this.location.scope.businessId], ['business-catalogs', this.location.scope.businessId], ['item-settings', this.location.scope.businessId], ['godown', 'main']] as const)
        if (!this.readRecord(entity, id)) throw new DesktopStorageError('conflict', 'The workspace download is missing required defaults.');
      for (const kind of ['stock', 'ledger'] as const) if (manifest.datasets.includes(kind))
        for (const fact of this.readConfirmedFacts(kind)) if (!seen.has(`${kind}:${fact.value.id}`)) throw new DesktopStorageError('conflict', 'The server snapshot is missing retained history. Existing data was retained.');
      this.db.prepare('UPDATE download_state SET cursor=?,pending=NULL WHERE singleton=1').run(manifest.id);
      this.db.prepare('UPDATE sync_state SET last_seq=?,bootstrap_complete=1 WHERE singleton=1').run(manifest.headSeq);
      this.db.exec('DELETE FROM download_pages');
    }).immediate();
  }

  resetDownload() {
    this.db.transaction(() => {
      this.db.exec('DELETE FROM download_pages; UPDATE download_state SET cursor=NULL,pending=NULL; UPDATE sync_state SET bootstrap_complete=0;');
    }).immediate();
  }

  async backup(target: string) {
    try { await snapshot(this.db, resolve(target)); }
    catch (error) { throw storageFailure(error); }
  }

  async restore(source: string) {
    if (this.status().pendingCount) throw new DesktopStorageError('pending_work', 'Export and resolve current pending work before replacing this workspace.');
    const stagePath = join(dirname(this.filename), `restore-${randomUUID()}.sqlite`);
    let input: Database.Database | undefined;
    let stage: DesktopWorkspace | undefined;
    try {
      input = new Database(resolve(source), { readonly: true, fileMustExist: true });
      input.pragma('trusted_schema = OFF');
      assertIdentity(input, this.location);
      if (input.pragma('quick_check', { simple: true }) !== 'ok' || (input.pragma('foreign_key_check') as unknown[]).length)
        throw new DesktopStorageError('invalid_backup', 'The recovery file failed database integrity checks.');
      await snapshot(input, stagePath);
      input.close(); input = undefined;
      stage = await DesktopWorkspace.open(this.options, desktopMigrations, stagePath);
      const schema = (db: Database.Database) => JSON.stringify(db.prepare('SELECT type, name, tbl_name, sql FROM sqlite_master ORDER BY name').all());
      if (schema(stage.db) !== schema(this.db))
        throw new DesktopStorageError('invalid_backup', 'The recovery file has an unexpected database schema.');
      // Validate decryption and schemas before touching the current database.
      for (const row of stage.db.prepare('SELECT entity, record_id FROM records').all() as { entity: LocalRecord['entity']; record_id: string }[])
        stage.readRecord(row.entity, row.record_id);
      stage.readConfirmedFacts('stock'); stage.readConfirmedFacts('ledger');
      const intents = new Map<string, LocalSave>();
      // shortcut: Phase 2 stores only pending intents; validate protected receipts when Phase 5 adds other states.
      for (const row of stage.db.prepare('SELECT mutation_id, intent_hash, payload, status, attempts, result, last_error FROM pending_commands').all() as (PayloadRow & { mutation_id: string; intent_hash: string; status: string; attempts: number; result: Buffer | null; last_error: Buffer | null })[]) {
        const saved = localSaveSchema.parse(stage.unseal(`command:${row.mutation_id}`, row.payload));
        if (saved.command.mutationId !== row.mutation_id || hash(JSON.stringify(saved)) !== row.intent_hash ||
            row.status !== 'pending' || row.attempts !== 0 || row.result !== null || row.last_error !== null)
          throw new DesktopStorageError('invalid_backup', 'The recovery command identity is inconsistent.');
        intents.set(row.mutation_id, saved);
      }
      for (const row of stage.db.prepare('SELECT * FROM pending_records').all() as (PayloadRow & { mutation_id: string; entity: string; record_id: string })[]) {
        const record = stage.checkRecord(stage.unseal(`pending:${row.mutation_id}:${row.entity}:${row.record_id}`, row.payload));
        const saved = intents.get(row.mutation_id)?.records.find(value => value.entity === row.entity && value.recordId === row.record_id);
        if (JSON.stringify(record) !== JSON.stringify(saved)) throw new DesktopStorageError('invalid_backup', 'Pending record does not match its command.');
      }
      for (const row of stage.db.prepare('SELECT * FROM stock_facts').all() as (PayloadRow & { id: string; item_id: string; godown_id: string; qty_milli: number; date: string; created_at: string; mutation_id: string | null })[]) {
        const fact = stockMovementSchema.parse(stage.unseal(`stock:${row.id}`, row.payload));
        if (fact.id !== row.id || fact.itemId !== row.item_id || fact.godownId !== row.godown_id || fact.qtyMilli !== row.qty_milli || fact.date !== row.date || fact.createdAt !== row.created_at ||
            (row.mutation_id && !intents.get(row.mutation_id)?.stock.some(value => JSON.stringify(value) === JSON.stringify(fact))))
          throw new DesktopStorageError('invalid_backup', 'Stock recovery facts are inconsistent.');
      }
      for (const row of stage.db.prepare('SELECT * FROM ledger_facts').all() as (PayloadRow & { id: string; party_id: string; amount_paise: number; date: string; created_at: string; source: string; mutation_id: string | null })[]) {
        const fact = localLedgerFactSchema.parse(stage.unseal(`ledger:${row.id}`, row.payload));
        if (fact.id !== row.id || fact.partyId !== row.party_id || fact.amountPaise !== row.amount_paise || fact.date !== row.date || fact.createdAt !== row.created_at || fact.source !== row.source ||
            (row.mutation_id && !intents.get(row.mutation_id)?.ledger.some(value => JSON.stringify(value) === JSON.stringify(fact))))
          throw new DesktopStorageError('invalid_backup', 'Ledger recovery facts are inconsistent.');
      }
      // Verify missing rows as well as altered rows before accepting a recovery copy.
      for (const [id, intent] of intents) {
        const count = (table: string) => (stage!.db.prepare(`SELECT count(*) AS count FROM ${table} WHERE mutation_id = ?`).get(id) as { count: number }).count;
        const dependencies = stage.db.prepare('SELECT depends_on FROM command_dependencies WHERE mutation_id = ? ORDER BY depends_on').all(id) as { depends_on: string }[];
        if (count('pending_records') !== intent.records.length || count('stock_facts') !== intent.stock.length || count('ledger_facts') !== intent.ledger.length ||
            JSON.stringify(dependencies.map(value => value.depends_on)) !== JSON.stringify([...intent.command.dependsOn].sort()))
          throw new DesktopStorageError('invalid_backup', 'Recovery is missing command effects or dependencies.');
      }
      if ((stage.db.prepare('SELECT count(*) AS count FROM conflicts').get() as { count: number }).count)
        throw new DesktopStorageError('invalid_backup', 'This recovery file needs a newer conflict workflow.');
      stage.db.transaction(() => {
        stage!.db.exec('DELETE FROM offline_grants; UPDATE sync_state SET bootstrap_complete = 0, requires_online_validation = 1;');
        stage!.resetDownload();
      })();
      stage.close(); stage = undefined;
      const original = join(dirname(this.filename), `before-restore-${randomUUID()}.sqlite`);
      const marker = join(dirname(this.filename), 'restore-state.json');
      writeFileSync(marker, JSON.stringify({ original: basename(original), stage: basename(stagePath) }), { flag: 'wx', mode: 0o600 });
      flushFile(marker);
      this.close();
      renameSync(this.filename, original);
      try { renameSync(stagePath, this.filename); }
      catch (error) { renameSync(original, this.filename); throw error; }
      this.db = new Database(this.filename);
      configure(this.db);
      rmSync(marker);
    } catch (error) {
      if (!this.db.open && existsSync(this.filename)) { this.db = new Database(this.filename); configure(this.db); }
      const failure = storageFailure(error);
      if (failure.code === 'storage_full' || failure.code === 'storage_busy') throw failure;
      throw error instanceof DesktopStorageError ? error : new DesktopStorageError('invalid_backup', 'Recovery could not complete. The current database and original recovery file were retained.', error);
    } finally {
      input?.close(); stage?.close();
      for (const file of [stagePath, `${stagePath}-wal`, `${stagePath}-shm`]) rmSync(file, { force: true });
    }
  }

  close() {
    if (!this.db.open) return;
    const checkpoint = this.db.pragma('wal_checkpoint(TRUNCATE)') as { busy: number }[];
    if (checkpoint[0]?.busy) throw new DesktopStorageError('storage_busy', 'The workspace is still in use; retry after the current operation finishes.');
    this.db.close();
  }
}
