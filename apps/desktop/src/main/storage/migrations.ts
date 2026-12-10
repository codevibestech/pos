// Append only after release. SQLite migrations stay with the desktop adapter.
export const desktopMigrations = [{ version: 1, sql: `
  CREATE TABLE workspace_identity (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    environment TEXT NOT NULL, user_id TEXT NOT NULL, business_id TEXT NOT NULL
  ) STRICT;
  CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, checksum TEXT NOT NULL) STRICT;
  CREATE TABLE records (
    entity TEXT NOT NULL, record_id TEXT NOT NULL, version INTEGER NOT NULL CHECK(version >= 0),
    payload BLOB NOT NULL, PRIMARY KEY(entity, record_id)
  ) STRICT;
  CREATE TABLE pending_commands (
    mutation_id TEXT PRIMARY KEY, intent_hash TEXT NOT NULL, payload BLOB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'rejected', 'conflict')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0), created_at TEXT NOT NULL,
    result BLOB, last_error BLOB
  ) STRICT;
  CREATE TABLE command_dependencies (
    mutation_id TEXT NOT NULL REFERENCES pending_commands(mutation_id),
    depends_on TEXT NOT NULL REFERENCES pending_commands(mutation_id),
    PRIMARY KEY(mutation_id, depends_on), CHECK(mutation_id <> depends_on)
  ) STRICT;
  CREATE INDEX pending_command_order ON pending_commands(status, created_at, mutation_id);
  CREATE TABLE pending_records (
    mutation_id TEXT NOT NULL REFERENCES pending_commands(mutation_id),
    entity TEXT NOT NULL, record_id TEXT NOT NULL, payload BLOB NOT NULL,
    PRIMARY KEY(mutation_id, entity, record_id)
  ) STRICT;
  CREATE TABLE stock_facts (
    id TEXT PRIMARY KEY, item_id TEXT NOT NULL, godown_id TEXT NOT NULL,
    qty_milli INTEGER NOT NULL CHECK(abs(qty_milli) <= 9007199254740991),
    date TEXT NOT NULL, created_at TEXT NOT NULL,
    mutation_id TEXT REFERENCES pending_commands(mutation_id), payload BLOB NOT NULL
  ) STRICT;
  CREATE INDEX stock_fact_item ON stock_facts(item_id, godown_id, date, id);
  CREATE TABLE ledger_facts (
    id TEXT PRIMARY KEY, party_id TEXT NOT NULL,
    amount_paise INTEGER NOT NULL CHECK(abs(amount_paise) <= 9007199254740991),
    date TEXT NOT NULL, created_at TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('party-opening', 'ledger')),
    mutation_id TEXT REFERENCES pending_commands(mutation_id), payload BLOB NOT NULL
  ) STRICT;
  CREATE INDEX ledger_fact_party ON ledger_facts(party_id, date, id);
  CREATE TABLE sync_state (
    singleton INTEGER PRIMARY KEY CHECK(singleton = 1),
    last_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_seq >= 0),
    bootstrap_complete INTEGER NOT NULL DEFAULT 0 CHECK(bootstrap_complete IN (0, 1)),
    requires_online_validation INTEGER NOT NULL DEFAULT 1 CHECK(requires_online_validation IN (0, 1))
  ) STRICT;
  INSERT INTO sync_state(singleton) VALUES(1);
  CREATE TABLE offline_grants (device_id TEXT PRIMARY KEY, payload BLOB NOT NULL) STRICT;
  CREATE TABLE conflicts (
    mutation_id TEXT PRIMARY KEY REFERENCES pending_commands(mutation_id), payload BLOB NOT NULL
  ) STRICT;
  CREATE TRIGGER immutable_stock_update BEFORE UPDATE ON stock_facts BEGIN SELECT RAISE(ABORT, 'Stock facts are immutable'); END;
  CREATE TRIGGER immutable_stock_delete BEFORE DELETE ON stock_facts BEGIN SELECT RAISE(ABORT, 'Stock facts are immutable'); END;
  CREATE TRIGGER immutable_ledger_update BEFORE UPDATE ON ledger_facts BEGIN SELECT RAISE(ABORT, 'Ledger facts are immutable'); END;
  CREATE TRIGGER immutable_ledger_delete BEFORE DELETE ON ledger_facts BEGIN SELECT RAISE(ABORT, 'Ledger facts are immutable'); END;
` }, { version: 2, sql: `
  CREATE TABLE download_state (singleton INTEGER PRIMARY KEY CHECK(singleton=1), cursor TEXT, pending BLOB) STRICT;
  INSERT INTO download_state(singleton) VALUES(1);
  CREATE TABLE download_pages (offset INTEGER PRIMARY KEY CHECK(offset>=0), payload BLOB NOT NULL) STRICT;
  CREATE TABLE confirmed_facts (kind TEXT NOT NULL CHECK(kind IN ('stock','ledger')), id TEXT NOT NULL,
    item_id TEXT, godown_id TEXT, party_id TEXT,
    qty_milli INTEGER CHECK(abs(qty_milli)<=9007199254740991),
    amount_paise INTEGER CHECK(abs(amount_paise)<=9007199254740991),
    date TEXT NOT NULL, created_at TEXT NOT NULL, payload BLOB NOT NULL, PRIMARY KEY(kind,id),
    CHECK((kind='stock' AND item_id IS NOT NULL AND godown_id IS NOT NULL AND qty_milli IS NOT NULL AND party_id IS NULL AND amount_paise IS NULL)
      OR (kind='ledger' AND party_id IS NOT NULL AND amount_paise IS NOT NULL AND item_id IS NULL AND godown_id IS NULL AND qty_milli IS NULL))) STRICT;
  CREATE INDEX confirmed_stock_item ON confirmed_facts(kind,item_id,godown_id,date,id);
  CREATE INDEX confirmed_ledger_party ON confirmed_facts(kind,party_id,date,id);
  CREATE TRIGGER immutable_confirmed_update BEFORE UPDATE ON confirmed_facts BEGIN SELECT RAISE(ABORT,'Confirmed facts are immutable'); END;
  CREATE TRIGGER immutable_confirmed_delete BEFORE DELETE ON confirmed_facts BEGIN SELECT RAISE(ABORT,'Confirmed facts are immutable'); END;
` }, { version: 3, sql: `
  ALTER TABLE pending_commands ADD COLUMN next_attempt_at INTEGER NOT NULL DEFAULT 0 CHECK(next_attempt_at>=0);
  ALTER TABLE pending_commands ADD COLUMN reconciled INTEGER NOT NULL DEFAULT 0 CHECK(reconciled IN (0,1));
  CREATE INDEX pending_command_retry ON pending_commands(status,next_attempt_at,created_at);
` }, { version: 4, sql: `
  CREATE INDEX pending_records_resource ON pending_records(entity,record_id,mutation_id);
` }, { version: 5, sql: `
  CREATE TABLE resolution_groups (id TEXT PRIMARY KEY,payload BLOB NOT NULL) STRICT;
  CREATE TABLE resolution_members (
    mutation_id TEXT PRIMARY KEY REFERENCES pending_commands(mutation_id),
    resolution_id TEXT NOT NULL REFERENCES resolution_groups(id),
    replacement_id TEXT REFERENCES pending_commands(mutation_id),
    CHECK(mutation_id<>replacement_id)
  ) STRICT;
  CREATE INDEX resolution_members_group ON resolution_members(resolution_id);
  CREATE TRIGGER immutable_resolution_group_update BEFORE UPDATE ON resolution_groups BEGIN SELECT RAISE(ABORT,'Resolution decisions are immutable'); END;
  CREATE TRIGGER immutable_resolution_group_delete BEFORE DELETE ON resolution_groups BEGIN SELECT RAISE(ABORT,'Resolution decisions are immutable'); END;
  CREATE TRIGGER immutable_resolution_member_update BEFORE UPDATE ON resolution_members BEGIN SELECT RAISE(ABORT,'Resolution decisions are immutable'); END;
  CREATE TRIGGER immutable_resolution_member_delete BEFORE DELETE ON resolution_members BEGIN SELECT RAISE(ABORT,'Resolution decisions are immutable'); END;
` }, {version:6,sql:`
 CREATE TABLE financial_issues (id TEXT PRIMARY KEY, device_id TEXT NOT NULL, year TEXT, serial INTEGER CHECK(serial>0 AND serial<=9007199254740991), payload BLOB NOT NULL,
 CHECK((year IS NULL AND serial IS NULL) OR (year IS NOT NULL AND serial IS NOT NULL)), UNIQUE(device_id,year,serial)) STRICT;
 CREATE TRIGGER immutable_issue_update BEFORE UPDATE ON financial_issues BEGIN SELECT RAISE(ABORT,'Issued documents are immutable'); END;
 CREATE TRIGGER immutable_issue_delete BEFORE DELETE ON financial_issues BEGIN SELECT RAISE(ABORT,'Issued documents are immutable'); END;
` }, {version:7,sql:`
 CREATE TABLE online_store_cache (key TEXT PRIMARY KEY, payload BLOB NOT NULL) STRICT;
 CREATE TABLE online_store_attempt (singleton INTEGER PRIMARY KEY CHECK(singleton=1), payload BLOB NOT NULL) STRICT;
 CREATE TABLE online_invoice_reservations (id TEXT PRIMARY KEY, order_id TEXT NOT NULL, device_id TEXT NOT NULL, year TEXT NOT NULL,
   serial INTEGER NOT NULL CHECK(serial>0 AND serial<=9007199254740991), state TEXT NOT NULL CHECK(state IN ('reserved','issued','void')),
   payload BLOB NOT NULL, UNIQUE(device_id,year,serial)) STRICT;
 CREATE UNIQUE INDEX online_reservation_live ON online_invoice_reservations(order_id) WHERE state IN ('reserved','issued');
 CREATE TRIGGER online_reservation_final BEFORE UPDATE ON online_invoice_reservations WHEN OLD.state<>'reserved'
   BEGIN SELECT RAISE(ABORT,'Issued or voided invoice numbers are final'); END;
 CREATE TRIGGER online_reservation_keep BEFORE DELETE ON online_invoice_reservations WHEN OLD.state<>'reserved'
   BEGIN SELECT RAISE(ABORT,'Issued or voided invoice numbers are final'); END;
` }] as const;
