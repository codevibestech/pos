import Database from 'better-sqlite3';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, openSync, closeSync, fsyncSync, renameSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { onlineInvoiceReservationSchema, onlineOrderWriteAttemptSchema, type OnlineInvoiceReservation, type OnlineOrderWriteAttempt, financialIntentSchema, financialIssueSchema, financialSeriesSchema, isFinancialCommand, type FinancialIssue, type OfflineGrantClaims, resolutionAuditSchema, resolutionDecisionSchema, type ResolutionDecision, type ResolutionPreview, commandResponseValidators, localWorkspaceDataSchema, type LocalWorkspaceData, canonicalJson, localRecordSchema, localSaveSchema, localLedgerFactSchema, stockMovementSchema, localStorageStatusSchema, localWorkspaceScopeSchema, offlineStoredEnrollmentSchema, startDownloadSchema, downloadStateSchema, downloadManifestSchema, downloadPageSchema, downloadEntrySchema, downloadEntryIdentity, DOWNLOAD_PAGE_SIZE, commandReceiptSchema, commandQueueViewSchema, type CommandReceipt, type CommandQueueEntry, type DownloadEntry, type DownloadManifest, type DownloadPage, type DownloadProgress, type LocalRecord, type LocalSave, type LocalWorkspaceScope } from '@pos/contracts';
import { LocalWorkspaceModel, buildFinancialCommand, planLocalFinancialCommand, previewLocalInvoice, affectedLocalChanges, localChangeResources, localChangeSummaries } from '@pos/api-client';
import { financialYearTag,formatInvoiceNumber } from '@pos/domain';
import { desktopMigrations } from './migrations.ts';
import { DesktopStorageError, storageFailure } from './errors.ts';

const applicationId = 0x504f5301;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
type Protection = { encrypt(value: string): Buffer; decrypt(value: Buffer): string };
type Options = { directory: string; baseUrl: string; scope: LocalWorkspaceScope; protection: Protection };
type Migration = { version: number; sql: string };
type PayloadRow = { payload: Buffer };
type QueueRow = PayloadRow & { mutation_id: string; intent_hash: string; status: string; attempts: number; next_attempt_at: number; reconciled: number; result: Buffer | null; last_error: Buffer | null };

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
        (['business', 'business-catalogs', 'item-settings', 'invoice-settings'].includes(record.entity) && record.recordId !== this.location.scope.businessId))
      throw new DesktopStorageError('forbidden', 'The local record belongs to another business.');
    return record;
  }

  status() {
    const state = this.db.prepare('SELECT * FROM sync_state WHERE singleton = 1').get() as { bootstrap_complete: number; requires_online_validation: number };
    const count = (table: string, where = '') => (this.db.prepare(`SELECT count(*) AS count FROM ${table} ${where}`).get() as { count: number }).count;
    return localStorageStatusSchema.parse({ schemaVersion: this.db.pragma('user_version', { simple: true }),
      pendingCount: count('pending_commands', "WHERE status <> 'accepted' AND NOT EXISTS(SELECT 1 FROM resolution_members r WHERE r.mutation_id=pending_commands.mutation_id)"), conflictCount: count('conflicts', 'WHERE NOT EXISTS(SELECT 1 FROM resolution_members r WHERE r.mutation_id=conflicts.mutation_id)'),
      bootstrapComplete: Boolean(state.bootstrap_complete), requiresOnlineValidation: Boolean(state.requires_online_validation) });
  }

  readRecord(entity: LocalRecord['entity'], id: string): LocalRecord | null {
    const row = this.db.prepare('SELECT payload FROM records WHERE entity = ? AND record_id = ?').get(entity, id) as PayloadRow | undefined;
    return row ? this.checkRecord(this.unseal(`record:${entity}:${id}`, row.payload)) : null;
  }

  projectedRecord(entity: LocalRecord['entity'], id: string): LocalRecord | null {
    const rows=this.db.prepare(`SELECT c.* FROM pending_commands c JOIN pending_records r ON r.mutation_id=c.mutation_id
      WHERE c.reconciled=0 AND NOT EXISTS(SELECT 1 FROM resolution_members x WHERE x.mutation_id=c.mutation_id) AND r.entity=? AND r.record_id=? ORDER BY c.rowid DESC LIMIT 1`).all(entity,id) as QueueRow[];
    return rows[0] ? this.queueIntent(rows[0]).records.find(record => record.entity === entity && record.recordId === id) ?? null : this.readRecord(entity,id);
  }

  /** Main-process-only materialization; never exposed as a renderer save/SQL API. */
  localData(): LocalWorkspaceData {
    const records = (this.db.prepare('SELECT entity,record_id FROM records ORDER BY entity,record_id').all() as {entity:LocalRecord['entity'];record_id:string}[])
      .map(row => this.readRecord(row.entity,row.record_id)!);
    const commands = (this.db.prepare('SELECT * FROM pending_commands ORDER BY rowid').all() as QueueRow[])
      .map(row => ({save:this.queueIntent(row),status:row.status,reconciled:Boolean(row.reconciled),resolutionId:this.resolutionFor(row.mutation_id),...(row.result ? {receipt:this.unseal(`receipt:${row.mutation_id}`,row.result)}:{})}));
    this.resolutionAudits();
    return localWorkspaceDataSchema.parse({records,commands,
      stock:this.readConfirmedFacts('stock').flatMap(row => row.kind === 'stock' ? [row.value] : []),
      ledger:this.readConfirmedFacts('ledger').flatMap(row => row.kind === 'ledger' ? [row.value] : [])});
  }

  localTransaction<T>(work: () => T): T {
    try { return this.db.transaction(work).immediate(); }
    catch (error) {
      // Preserve shared validation/domain errors; translate only native storage failures.
      if (error && typeof error === 'object' && 'code' in error && String(error.code).startsWith('SQLITE_')) throw storageFailure(error);
      throw error;
    }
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
        const prior = this.db.prepare('SELECT * FROM pending_commands WHERE mutation_id = ?').get(id) as QueueRow | undefined;
        if (prior) {
          if (canonicalJson(this.queueIntent(prior)) !== canonicalJson(save)) throw new DesktopStorageError('conflict', 'The retry identity is already bound to another local save.');
          return;
        }
        this.db.prepare('INSERT INTO pending_commands(mutation_id, intent_hash, payload, created_at) VALUES(?, ?, ?, ?)')
          .run(id, intentHash, this.seal(`command:${id}`, save), new Date().toISOString());
        if(isFinancialCommand(save.command.operation))this.retainIssue(financialIssueSchema.parse((save.command.payload as {issued:unknown}).issued));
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

  /** Protected immutable issuance history survives reconciliation and owner-reviewed local voids. */
  financialIssues(): FinancialIssue[] {
    return (
      this.db.prepare("SELECT * FROM financial_issues ORDER BY rowid").all() as (PayloadRow & {
        id: string;
        device_id: string;
        year: string | null;
        serial: number | null;
      })[]
    ).map((row) => {
      const issue = financialIssueSchema.parse(this.unseal(`issue:${row.id}`, row.payload));
      const sequence = this.issueSequence(issue);
      if (
        issue.id !== row.id ||
        issue.deviceId !== row.device_id ||
        (sequence?.year ?? null) !== row.year ||
        (sequence?.serial ?? null) !== row.serial ||
        issue.transaction.businessId !== this.location.scope.businessId
      )
        throw new DesktopStorageError("invalid_backup", "Issued document history is inconsistent.");
      return issue;
    });
  }
  financialIssueHistory(): FinancialIssue[] {
    const history = new Map(
      this.localData()
        .records.filter((row) => row.entity === "financial-issue")
        .map((row) => {
          const issue = financialIssueSchema.parse(row.value);
          return [issue.id, issue] as const;
        }),
    );
    for (const issue of this.financialIssues()) {
      const existing = history.get(issue.id);
      if (existing && canonicalJson(existing) !== canonicalJson(issue))
        throw new DesktopStorageError(
          "conflict",
          "Downloaded and locally issued snapshots differ. Original history was retained.",
        );
      history.set(issue.id, issue);
    }
    return [...history.values()].sort(
      (a, b) => a.issuedAt.localeCompare(b.issuedAt) || a.id.localeCompare(b.id),
    );
  }
  private issueSequence(issue: FinancialIssue) {
    if (
      !["transaction.create", "transaction.payment", "transaction.return"].includes(issue.operation)
    )
      return null;
    const [year, month] = issue.transaction.date.split("-").map(Number),
      financialYear = financialYearTag(year!, month!);
    const prefix = formatInvoiceNumber(issue.counterCode, financialYear, 1).slice(0, -4),
      number = issue.transaction.number;
    const serial = Number(number.slice(prefix.length));
    if (
      !number.startsWith(prefix) ||
      !/^\d{4,}$/.test(number.slice(prefix.length)) ||
      !Number.isSafeInteger(serial) ||
      serial < 1
    )
      throw new DesktopStorageError(
        "invalid_request",
        "Use the registered device and financial-year series.",
      );
    return { year: financialYear, serial };
  }
  private retainIssue(issue: FinancialIssue) {
    const prior = this.financialIssues().find((row) => row.id === issue.id);
    if (prior) {
      if (canonicalJson(prior) !== canonicalJson(issue))
        throw new DesktopStorageError("conflict", "Issued document history cannot be rewritten.");
      return;
    }
    const sequence = this.issueSequence(issue);
    this.db
      .prepare("INSERT INTO financial_issues VALUES(?,?,?,?,?)")
      .run(
        issue.id,
        issue.deviceId,
        sequence?.year ?? null,
        sequence?.serial ?? null,
        this.seal(`issue:${issue.id}`, issue),
      );
  }
  /** Next unused serial: server baseline, local issues and online-order reservations. */
  private nextSerial(deviceId: string, year: string, baseline: number) {
    const issued = this.financialIssues()
      .filter((row) => row.deviceId === deviceId)
      .map((row) => this.issueSequence(row))
      .filter((row) => row?.year === year)
      .map((row) => row!.serial);
    const reserved = this.onlineReservations()
      .filter((row) => row.deviceId === deviceId && row.year === year)
      .map((row) => row.serial);
    const next = [...issued, ...reserved].reduce((value, serial) => Math.max(value, serial + 1), baseline);
    if (!Number.isSafeInteger(next) || next < 1)
      throw new DesktopStorageError("conflict", "Device series is exhausted.");
    return next;
  }
  onlineReservations(): OnlineInvoiceReservation[] {
    return (this.db.prepare("SELECT * FROM online_invoice_reservations ORDER BY rowid").all() as (PayloadRow & {
      id: string; order_id: string; device_id: string; year: string; serial: number; state: string;
    })[]).map((row) => {
      const value = onlineInvoiceReservationSchema.parse(this.unseal(`online-number:${row.id}`, row.payload));
      if (value.id !== row.id || value.orderId !== row.order_id || value.deviceId !== row.device_id || value.year !== row.year ||
        value.serial !== row.serial || value.state !== row.state)
        throw new DesktopStorageError("invalid_backup", "Reserved invoice numbers are inconsistent.");
      return value;
    });
  }
  private saveReservation(value: OnlineInvoiceReservation, insert: boolean) {
    const sealed = this.seal(`online-number:${value.id}`, value);
    if (insert)
      this.db.prepare("INSERT INTO online_invoice_reservations VALUES(?,?,?,?,?,?,?)")
        .run(value.id, value.orderId, value.deviceId, value.year, value.serial, value.state, sealed);
    else
      this.db.prepare("UPDATE online_invoice_reservations SET state=?, payload=? WHERE id=? AND state='reserved'")
        .run(value.state, sealed, value.id);
  }
  /**
   * Hold one device-series number for an online order's conversion. A retry for the
   * same order and financial year keeps its number; offline issuance skips it.
   */
  reserveOnlineInvoiceNumber(orderId: string, date: string, claims: OfflineGrantClaims, newId: () => string) {
    return this.localTransaction(() => {
      if (claims.financialVersion !== 1 || !claims.counterCode || claims.role !== "owner" ||
        claims.userId !== this.location.scope.userId || claims.businessId !== this.location.scope.businessId)
        throw new DesktopStorageError("offline_permission_denied", "Reconnect to authorize invoice numbering on this device.");
      const savedSeries = this.readRecord("device-series", claims.deviceId);
      if (!savedSeries)
        throw new DesktopStorageError("bootstrap_required", "Reconnect to download this device's invoice series first.");
      const series = financialSeriesSchema.parse(savedSeries.value);
      if (series.counterCode !== claims.counterCode)
        throw new DesktopStorageError("bootstrap_required", "Refresh the registered device series before issuing documents.");
      const [y, m] = date.split("-").map(Number), year = financialYearTag(y!, m!);
      const prior = this.liveReservation(orderId);
      if (prior?.state === "issued")
        throw new DesktopStorageError("conflict", "This order was already invoiced from this device.");
      if (prior && prior.year === year && prior.deviceId === claims.deviceId) return prior.number;
      // A changed financial year (or device) needs another series; the old number is freed or kept as a gap.
      if (prior) this.releaseOnlineInvoiceNumber(orderId);
      const serial = this.nextSerial(claims.deviceId, year, series.nextByYear[year] ?? 1);
      const value = onlineInvoiceReservationSchema.parse({
        id: newId(), orderId, deviceId: claims.deviceId, year, serial, state: "reserved",
        number: formatInvoiceNumber(claims.counterCode, year, serial),
      });
      this.saveReservation(value, true);
      return value.number;
    });
  }
  private liveReservation(orderId: string) {
    return this.onlineReservations().find((row) => row.orderId === orderId && row.state !== "void") ?? null;
  }
  completeOnlineInvoiceNumber(orderId: string) {
    this.localTransaction(() => {
      const prior = this.liveReservation(orderId);
      if (prior?.state === "reserved") this.saveReservation({ ...prior, state: "issued" }, false);
    });
  }
  /** Free a reserved number when it is still the newest in its series; otherwise keep it as a gap. */
  releaseOnlineInvoiceNumber(orderId: string) {
    return this.localTransaction(() => {
      const attempt = this.readOnlineAttempt();
      if (attempt?.kind === "invoice" && attempt.id === orderId)
        throw new DesktopStorageError("conflict", "Recover the unconfirmed conversion before releasing its number.");
      const prior = this.liveReservation(orderId);
      if (prior?.state !== "reserved") return null;
      const savedSeries = this.readRecord("device-series", prior.deviceId);
      const baseline = savedSeries ? (financialSeriesSchema.parse(savedSeries.value).nextByYear[prior.year] ?? 1) : 1;
      this.db.prepare("DELETE FROM online_invoice_reservations WHERE id=? AND state='reserved'").run(prior.id);
      if (this.nextSerial(prior.deviceId, prior.year, baseline) === prior.serial) return "freed" as const;
      this.saveReservation({ ...prior, state: "void" }, true);
      return "void" as const;
    });
  }
  readOnlineAttempt(): OnlineOrderWriteAttempt | null {
    const row = this.db.prepare("SELECT payload FROM online_store_attempt WHERE singleton=1").get() as PayloadRow | undefined;
    return row ? onlineOrderWriteAttemptSchema.parse(this.unseal("online-attempt", row.payload)) : null;
  }
  /** Persist the exact request before sending; a different unconfirmed request blocks it. */
  beginOnlineAttempt(input: OnlineOrderWriteAttempt) {
    return this.localTransaction(() => {
      const attempt = onlineOrderWriteAttemptSchema.parse(input), prior = this.readOnlineAttempt();
      if (prior && canonicalJson(prior) !== canonicalJson(attempt))
        throw new DesktopStorageError("conflict",
          "An earlier online-store action is unconfirmed. Reload Online Orders and recover it before changing the request.");
      if (!prior) this.db.prepare("INSERT INTO online_store_attempt VALUES(1,?)").run(this.seal("online-attempt", attempt));
      return prior !== null;
    });
  }
  clearOnlineAttempt() { this.db.prepare("DELETE FROM online_store_attempt").run(); }
  readOnlineCache(key: string): { value: unknown; cachedAt: string } | null {
    const row = this.db.prepare("SELECT payload FROM online_store_cache WHERE key=?").get(hash(key)) as PayloadRow | undefined;
    if (!row) return null;
    const saved = this.unseal(`online-cache:${key}`, row.payload) as { value: unknown; cachedAt: string };
    return { value: saved.value, cachedAt: saved.cachedAt };
  }
  writeOnlineCache(key: string, value: unknown, cachedAt: string) {
    this.db.prepare("INSERT INTO online_store_cache VALUES(?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload")
      .run(hash(key), this.seal(`online-cache:${key}`, { value, cachedAt }));
  }
  issueFinancial(input: unknown, claims: OfflineGrantClaims, now: string, newId: () => string) {
    const intent = financialIntentSchema.parse(input);
    return this.localTransaction(() => {
      if (
        claims.financialVersion !== 1 ||
        !claims.counterCode ||
        claims.userId !== this.location.scope.userId ||
        claims.businessId !== this.location.scope.businessId ||
        claims.role !== "owner"
      )
        throw new DesktopStorageError(
          "offline_permission_denied",
          "Reconnect to authorize financial-v1 offline operations.",
        );
      const data = this.localData();
      const prior = data.commands.find(
        (row) => row.save.command.mutationId === intent.input.mutationId,
      );
      if (prior) {
        if (
          prior.resolutionId ||
          canonicalJson(prior.save.financialInput) !== canonicalJson(intent)
        )
          throw new DesktopStorageError(
            "conflict",
            "Retry identity is already bound to another or resolved save.",
          );
        return commandResponseValidators[prior.save.command.operation].parse(prior.save.result);
      }
      const savedSeries = this.readRecord("device-series", claims.deviceId);
      if (!savedSeries)
        throw new DesktopStorageError(
          "bootstrap_required",
          "Reconnect to download the financial-v1 workspace before issuing documents.",
        );
      const series = financialSeriesSchema.parse(savedSeries.value);
      if (series.counterCode !== claims.counterCode)
        throw new DesktopStorageError(
          "bootstrap_required",
          "Refresh the registered device series before issuing documents.",
        );
      const model = new LocalWorkspaceModel(data, this.location.scope, now, newId);
      let number: string | undefined;
      if (["invoice.issue", "payment.issue", "return.issue"].includes(intent.operation)) {
        const date = (intent.input as { date: string }).date,
          [y, m] = date.split("-").map(Number),
          year = financialYearTag(y!, m!);
        number = formatInvoiceNumber(
          claims.counterCode,
          year,
          this.nextSerial(claims.deviceId, year, series.nextByYear[year] ?? 1),
        );
      }
      const command = buildFinancialCommand(
        model,
        intent,
        { deviceId: claims.deviceId, counterCode: claims.counterCode },
        number,
      );
      if (!claims.permissions.includes(command.operation))
        throw new DesktopStorageError(
          "offline_permission_denied",
          "This financial operation is not authorized.",
        );
      const save = planLocalFinancialCommand(model, command);
      save.financialInput = intent;
      if (Buffer.byteLength(JSON.stringify({ commands: [save.command] }), "utf8") > 1_900_000)
        throw new DesktopStorageError(
          "invalid_request",
          "This document exceeds the offline upload limit. Reduce the number of lines or allocations before issuing it.",
        );
      this.commit(save);
      return save.result;
    });
  }
  previewFinancialRevision(input:unknown,claims:OfflineGrantClaims,now:string,newId:()=>string){
    const intent=financialIntentSchema.parse(input);
    if(intent.operation!=='invoice.revise'||!claims.counterCode||claims.role!=='owner'||!claims.permissions.includes('invoice.revise'))throw new DesktopStorageError('invalid_request','Choose an invoice revision.');
    const model=new LocalWorkspaceModel(this.localData(),this.location.scope,now,newId);
    return planLocalFinancialCommand(model,buildFinancialCommand(model,intent,{deviceId:claims.deviceId,counterCode:claims.counterCode})).result;
  }
  previewFinancial(input: unknown, deviceId: string, now: string, newId: () => string) {
    return previewLocalInvoice(
      new LocalWorkspaceModel(this.localData(), this.location.scope, now, newId),
      input,
      deviceId,
    );
  }
  pending(): LocalSave[] {
    return (this.db.prepare("SELECT mutation_id, payload FROM pending_commands WHERE status <> 'accepted' AND NOT EXISTS(SELECT 1 FROM resolution_members r WHERE r.mutation_id=pending_commands.mutation_id) ORDER BY created_at, mutation_id").all() as (PayloadRow & { mutation_id: string })[])
      .map(row => localSaveSchema.parse(this.unseal(`command:${row.mutation_id}`, row.payload)));
  }

  private queueIntent(row: QueueRow) {
    const original = this.unseal(`command:${row.mutation_id}`, row.payload);
    const save = localSaveSchema.parse(original);
    if (save.result !== undefined) commandResponseValidators[save.command.operation].parse(save.result);
    if (save.command.mutationId !== row.mutation_id || hash(JSON.stringify(original)) !== row.intent_hash)
      throw new DesktopStorageError('invalid_backup', 'The recovery command identity is inconsistent.');
    if (row.status === 'pending') {
      if (row.result || row.last_error || row.reconciled) throw new DesktopStorageError('invalid_backup', 'Pending command state is inconsistent.');
    } else {
      if (!row.result) throw new DesktopStorageError('invalid_backup', 'The command receipt is missing.');
      const receipt = this.checkReceipt(this.unseal(`receipt:${row.mutation_id}`, row.result), save);
      if (receipt.status !== row.status || (row.reconciled && receipt.status !== 'accepted'))
        throw new DesktopStorageError('invalid_backup', 'Command receipt and state do not match.');
      if (row.reconciled) {
        const state = this.db.prepare('SELECT last_seq FROM sync_state WHERE singleton=1').get() as { last_seq: number };
        if (receipt.appliedSeq! > state.last_seq) throw new DesktopStorageError('invalid_backup', 'The command was reconciled before its server changes were downloaded.');
      }
      const failure = this.db.prepare('SELECT payload FROM conflicts WHERE mutation_id=?').get(row.mutation_id) as PayloadRow | undefined;
      if (receipt.status === 'accepted' ? Boolean(failure) : !failure || canonicalJson(this.unseal(`conflict:${row.mutation_id}`, failure.payload)) !== canonicalJson(receipt))
        throw new DesktopStorageError('invalid_backup', 'The command recovery state is inconsistent.');
    }
    return save;
  }

  private checkReceipt(input: unknown, save: LocalSave): CommandReceipt {
    const receipt = commandReceiptSchema.parse(input);
    if (receipt.userId !== this.location.scope.userId || receipt.businessId !== this.location.scope.businessId ||
        canonicalJson(receipt.command) !== canonicalJson(save.command))
      throw new DesktopStorageError('conflict', 'The server receipt does not match the saved command.');
    return receipt;
  }

  readyCommands(now: number): CommandQueueEntry[] {
    const rows = this.db.prepare(`SELECT * FROM pending_commands c WHERE c.status='pending' AND c.next_attempt_at<=? AND NOT EXISTS(SELECT 1 FROM resolution_members r WHERE r.mutation_id=c.mutation_id)
      AND NOT EXISTS (SELECT 1 FROM command_dependencies d JOIN pending_commands p ON p.mutation_id=d.depends_on
        WHERE d.mutation_id=c.mutation_id AND (p.status<>'accepted' OR EXISTS(SELECT 1 FROM resolution_members x WHERE x.mutation_id=p.mutation_id))) ORDER BY c.created_at,c.mutation_id LIMIT 25`).all(now) as QueueRow[];
    return rows.map(row => ({ command: this.queueIntent(row).command, attempts: row.attempts, nextAttemptAt: row.next_attempt_at }));
  }

  beginAttempt(id: string, now: number) {
    this.db.transaction(() => {
      const row = this.db.prepare('SELECT * FROM pending_commands WHERE mutation_id=?').get(id) as QueueRow | undefined;
      if (!row || row.status !== 'pending' || this.resolutionFor(id)) throw new DesktopStorageError('conflict', 'Command is no longer pending.');
      this.queueIntent(row);
      const delay = Math.min(300_000, 1000 * 2 ** Math.min(row.attempts, 9));
      this.db.prepare('UPDATE pending_commands SET attempts=attempts+1,next_attempt_at=? WHERE mutation_id=?').run(now + delay, id);
    }).immediate();
  }

  acknowledge(input: CommandReceipt) {
    this.db.transaction(() => {
      const row = this.db.prepare('SELECT * FROM pending_commands WHERE mutation_id=?').get(input.command.mutationId) as QueueRow | undefined;
      if (!row) throw new DesktopStorageError('conflict', 'Receipt has no saved command.');
      if(this.resolutionFor(row.mutation_id)) throw new DesktopStorageError('conflict','This change has already been resolved.');
      const receipt = this.checkReceipt(input, this.queueIntent(row));
      if (row.result) {
        if (canonicalJson(this.unseal(`receipt:${row.mutation_id}`, row.result)) !== canonicalJson(receipt))
          throw new DesktopStorageError('conflict', 'The server changed an existing command receipt.');
        return;
      }
      this.db.prepare('UPDATE pending_commands SET status=?,result=? WHERE mutation_id=?')
        .run(receipt.status, this.seal(`receipt:${row.mutation_id}`, receipt), row.mutation_id);
      if (receipt.status !== 'accepted') this.db.prepare('INSERT INTO conflicts VALUES(?,?)')
        .run(row.mutation_id, this.seal(`conflict:${row.mutation_id}`, receipt));
      this.reconcileCommands();
    }).immediate();
  }

  private reconcileCommands() {
    const { last_seq: seq } = this.db.prepare('SELECT last_seq FROM sync_state WHERE singleton=1').get() as { last_seq: number };
    const rows = this.db.prepare("SELECT * FROM pending_commands WHERE status='accepted' AND reconciled=0").all() as QueueRow[];
    for (const row of rows) {
      this.queueIntent(row);
      const receipt = commandReceiptSchema.parse(this.unseal(`receipt:${row.mutation_id}`, row.result!));
      if (receipt.appliedSeq! <= seq) this.db.prepare('UPDATE pending_commands SET reconciled=1 WHERE mutation_id=?').run(row.mutation_id);
    }
  }

  queueView() {
    const data=this.localData(), summaries=localChangeSummaries(data);
    const view={pending:0,accepted:0,awaitingDownload:0,conflicts:0,rejected:0,blocked:0,resolved:0,issues:[] as {mutationId:string;status:'conflict'|'rejected';operation:string;message:string}[],records:[] as {entity:LocalRecord['entity'];recordId:string;state:'pending'|'blocked'|'conflict'|'accepted'}[]};
    const states=new Map<string,typeof view.records[number]>();
    for(const summary of summaries){
      if(summary.status==='resolved'){view.resolved++;continue;}
      if(summary.status==='synchronized'){view.accepted++;continue;}
      if(summary.status==='accepted'){view.accepted++;view.awaitingDownload++;}
      else if(summary.status==='blocked'){view.pending++;view.blocked++;}
      else if(summary.status==='pending')view.pending++;
      else {
        if(summary.status==='conflict')view.conflicts++;else view.rejected++;
        if(view.issues.length<50)view.issues.push({mutationId:summary.mutationId,status:summary.status,operation:summary.operation,message:summary.message});
      }
      const entry=data.commands.find(row=>row.save.command.mutationId===summary.mutationId)!;
      const state=summary.status==='rejected'?'conflict':summary.status as 'pending'|'blocked'|'conflict'|'accepted';
      const resources=localChangeResources(entry.save);
      const priority={accepted:0,pending:1,blocked:2,conflict:3};
      for(const resource of resources){const key=resource.entity+':'+resource.recordId,old=states.get(key);if(!old || priority[state]>priority[old.state])states.set(key,{...resource,state});}
    }
    view.records=[...states.values()];return commandQueueViewSchema.parse(view);
  }

  resolutionFor(mutationId:string):string|null {
    return (this.db.prepare('SELECT resolution_id FROM resolution_members WHERE mutation_id=?').get(mutationId) as {resolution_id:string}|undefined)?.resolution_id??null;
  }
  resolutionDecision(id:string):ResolutionDecision|null {
    return this.resolutionAudits().find(audit=>audit.decision.id===id)?.decision??null;
  }
  resolutionAudits() {
    const groups=this.db.prepare('SELECT id,payload FROM resolution_groups ORDER BY rowid').all() as (PayloadRow & {id:string})[];
    const commands=(this.db.prepare('SELECT * FROM pending_commands ORDER BY rowid').all() as QueueRow[]).map(row=>({save:this.queueIntent(row),status:row.status as 'pending'|'accepted'|'conflict'|'rejected',reconciled:Boolean(row.reconciled)}));
    const raw={records:[],stock:[],ledger:[],commands};
    return groups.map(row=>{
      const audit=resolutionAuditSchema.parse(this.unseal(`resolution:${row.id}`,row.payload)),{decision,preview}=audit;
      const links=this.db.prepare('SELECT mutation_id,replacement_id FROM resolution_members WHERE resolution_id=? ORDER BY mutation_id').all(row.id) as {mutation_id:string;replacement_id:string|null}[];
      if(decision.id!==row.id || preview.id!==row.id || decision.rootId!==preview.rootId || decision.action!==preview.action || decision.scope.userId!==this.location.scope.userId || decision.scope.businessId!==this.location.scope.businessId || canonicalJson(decision.members)!==canonicalJson(preview.members) || new Set(decision.members.map(member=>member.mutationId)).size!==decision.members.length || canonicalJson(links)!==canonicalJson([...decision.members].sort((a,b)=>a.mutationId.localeCompare(b.mutationId)).map(member=>({mutation_id:member.mutationId,replacement_id:member.replacementId}))))
        throw new DesktopStorageError('invalid_backup','Resolution recovery identities are inconsistent.');
      const affected=affectedLocalChanges(raw,decision.rootId);
      if(canonicalJson(affected.map(entry=>entry.save.command.mutationId).sort())!==canonicalJson(decision.members.map(member=>member.mutationId).sort()))throw new DesktopStorageError('invalid_backup','Resolution recovery is missing dependent changes.');
      const root=this.db.prepare('SELECT result FROM pending_commands WHERE mutation_id=?').get(decision.rootId) as {result:Buffer};
      if(commandReceiptSchema.parse(this.unseal(`receipt:${decision.rootId}`,root.result)).deviceId!==decision.deviceId)throw new DesktopStorageError('invalid_backup','Resolution device identity is inconsistent.');
      for(const member of decision.members){
        if((decision.action==='replace')!==Boolean(member.replacementId))throw new DesktopStorageError('invalid_backup','Resolution replacement is missing.');
        if(member.replacementId){const replacement=commands.find(entry=>entry.save.command.mutationId===member.replacementId),expected=preview.replacements.find(save=>save.command.mutationId===member.replacementId);if(!replacement || !expected || canonicalJson(replacement.save)!==canonicalJson(expected))throw new DesktopStorageError('invalid_backup','Resolution replacement payload changed.');}
      }
      if(preview.replacements.length!==decision.members.filter(member=>member.replacementId).length)throw new DesktopStorageError('invalid_backup','Resolution replacement count is inconsistent.');
      return audit;
    });
  }
  applyResolution(preview:ResolutionPreview,basedOn:string,deviceId:string,now:string):ResolutionDecision {
    return this.localTransaction(()=>{
      const prior=this.resolutionDecision(preview.id);if(prior)return prior;
      if(new Date(preview.expiresAt).getTime()<=new Date(now).getTime() || this.recoveryFingerprint()!==basedOn)throw new DesktopStorageError('conflict','Downloaded data or local changes changed after review. Preview the resolution again.');
      const data=this.localData(),affected=affectedLocalChanges(data,preview.rootId);
      if(canonicalJson(affected.map(entry=>entry.save.command.mutationId))!==canonicalJson(preview.affected.map(entry=>entry.mutationId)))throw new DesktopStorageError('conflict','The dependent changes changed after review.');
      for(const save of preview.replacements)this.commit(save);
      const decision=resolutionDecisionSchema.parse({id:preview.id,scope:this.location.scope,deviceId,rootId:preview.rootId,action:preview.action,decidedAt:now,members:preview.members});
      const audit=resolutionAuditSchema.parse({decision,preview,basedOn});
      this.db.prepare('INSERT INTO resolution_groups VALUES(?,?)').run(decision.id,this.seal(`resolution:${decision.id}`,audit));
      for(const member of decision.members)this.db.prepare('INSERT INTO resolution_members VALUES(?,?,?)').run(member.mutationId,decision.id,member.replacementId);
      this.resolutionAudits();return decision;
    });
  }
  recoveryFingerprint(){return hash(canonicalJson(this.localData()));}

  retryPending() { this.db.prepare("UPDATE pending_commands SET next_attempt_at=0 WHERE status='pending'").run(); }

  pendingEffects() {
    return (this.db.prepare('SELECT * FROM pending_commands WHERE reconciled=0 AND NOT EXISTS(SELECT 1 FROM resolution_members r WHERE r.mutation_id=pending_commands.mutation_id) ORDER BY created_at,mutation_id').all() as QueueRow[])
      .map(row => this.queueIntent(row));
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
        Boolean(manifest.includeFinancials)!==Boolean(progress.request.includeFinancials) || Boolean(manifest.includeStaff)!==Boolean(progress.request.includeStaff) || Boolean(manifest.includeQuotations)!==Boolean(progress.request.includeQuotations) || Boolean(manifest.includeCashBank)!==Boolean(progress.request.includeCashBank) || Boolean(manifest.includeItemProvenance)!==Boolean(progress.request.includeItemProvenance) ||
        manifest.userId !== this.location.scope.userId || manifest.businessId !== this.location.scope.businessId || manifest.headSeq < lastSeq)
      throw new DesktopStorageError('forbidden', 'The download does not match this workspace or request.');
    this.saveDownloadProgress({ ...progress, manifest });
  }

  private checkDownloadEntry(entry: DownloadEntry, manifest: DownloadManifest) {
    const identity = downloadEntryIdentity(entry);
    if (!manifest.datasets.includes(identity.dataset) || ((identity.dataset === 'party-bank' || identity.dataset === 'staff' || identity.dataset === 'staff-attendance' || identity.dataset === 'staff-settings') && manifest.role !== 'owner'))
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
      const immutable = new Map<string, LocalRecord>();
      for (const entity of ['transaction', 'transaction-revision', 'transaction-cancellation', 'payment-allocation', 'legacy-invoice', 'financial-issue'] as const) if (manifest.datasets.includes(entity))
        for (const row of this.db.prepare('SELECT record_id FROM records WHERE entity=?').all(entity) as { record_id: string }[])
          immutable.set(`${entity}:${row.record_id}`, this.readRecord(entity, row.record_id)!);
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
            const previous=immutable.get(key);
            // Phase 6 adds legacy line identities without changing any original invoice facts.
            const comparable=record.entity === 'legacy-invoice' && previous && !('itemIds' in previous.value) && 'itemIds' in record.value
              ? {...record,value:Object.fromEntries(Object.entries(record.value).filter(([name]) => name !== 'itemIds'))} : record;
            if (previous && canonicalJson(previous) !== canonicalJson(comparable)) throw new DesktopStorageError('conflict', 'An immutable server document changed. Existing data was retained.');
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
      if(manifest.includeFinancials && (!this.readRecord('invoice-settings',this.location.scope.businessId) || !this.readRecord('device-series',manifest.deviceId)))throw new DesktopStorageError('conflict','The financial workspace download is missing invoice settings or the registered device series.');
      for (const kind of ['stock', 'ledger'] as const) if (manifest.datasets.includes(kind))
        for (const fact of this.readConfirmedFacts(kind)) if (!seen.has(`${kind}:${fact.value.id}`)) throw new DesktopStorageError('conflict', 'The server snapshot is missing retained history. Existing data was retained.');
      this.db.prepare('UPDATE download_state SET cursor=?,pending=NULL WHERE singleton=1').run(manifest.id);
      this.db.prepare('UPDATE sync_state SET last_seq=?,bootstrap_complete=1 WHERE singleton=1').run(manifest.headSeq);
      this.reconcileCommands();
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
      for (const row of stage.db.prepare('SELECT * FROM pending_commands').all() as QueueRow[]) {
        const saved = stage.queueIntent(row);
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
      const stagedIssues=stage.financialIssues();
      for(const issue of this.financialIssues())if(!stagedIssues.some(row=>canonicalJson(row)===canonicalJson(issue)))throw new DesktopStorageError('pending_work','This backup would roll back issued documents or consumed numbers. Use a newer recovery file.');
      for(const intent of intents.values())if(isFinancialCommand(intent.command.operation)&&!stagedIssues.some(row=>canonicalJson(row)===canonicalJson((intent.command.payload as {issued:unknown}).issued)))throw new DesktopStorageError('invalid_backup','Recovery is missing an issued financial document.');
      const stagedAudits=stage.resolutionAudits();
      for(const audit of this.resolutionAudits())if(!stagedAudits.some(candidate=>canonicalJson(candidate)===canonicalJson(audit)))throw new DesktopStorageError('pending_work','This backup would roll back recorded conflict decisions. Use a newer recovery file.');
      stage.queueView();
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
