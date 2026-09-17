/**
 * Local SQLite schema, applied in order. Append only — never edit a migration
 * that has shipped, or devices in the field end up with a different schema
 * than new installs.
 *
 * Mirrors the server's shape with the same rules: money is INTEGER paise,
 * quantities are INTEGER scaled by 1000, ids are client-generated UUIDv7,
 * and transactions are append-only.
 */
export const MIGRATIONS: string[] = [
  // 0001 — master data, transactions, and the sync plumbing
  `
  CREATE TABLE items (
    id                   TEXT PRIMARY KEY,
    name                 TEXT NOT NULL,
    hsn                  TEXT,
    unit                 TEXT NOT NULL DEFAULT 'PCS',
    sale_price_paise     INTEGER NOT NULL DEFAULT 0,
    purchase_price_paise INTEGER NOT NULL DEFAULT 0,
    gst_rate_bp          INTEGER NOT NULL DEFAULT 0,
    cess_rate_bp         INTEGER NOT NULL DEFAULT 0,
    price_is_inclusive   INTEGER NOT NULL DEFAULT 0,
    version              INTEGER NOT NULL DEFAULT 1,
    updated_at           TEXT NOT NULL,
    deleted_at           TEXT
  );

  CREATE TABLE parties (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    phone      TEXT,
    gstin      TEXT,
    state_code INTEGER,
    version    INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE invoices (
    id                   TEXT PRIMARY KEY,
    number               TEXT NOT NULL UNIQUE,
    fin_year             TEXT NOT NULL,
    party_id             TEXT,
    party_name_snapshot  TEXT,
    supply_type          TEXT NOT NULL,
    taxable_paise        INTEGER NOT NULL,
    cgst_paise           INTEGER NOT NULL,
    sgst_paise           INTEGER NOT NULL,
    igst_paise           INTEGER NOT NULL,
    cess_paise           INTEGER NOT NULL,
    round_off_paise      INTEGER NOT NULL,
    total_paise          INTEGER NOT NULL,
    reverses_id          TEXT,
    issued_at            TEXT NOT NULL
  );

  CREATE TABLE invoice_lines (
    id             TEXT PRIMARY KEY,
    invoice_id     TEXT NOT NULL REFERENCES invoices(id),
    line_no        INTEGER NOT NULL,
    item_id        TEXT,
    name_snapshot  TEXT NOT NULL,
    hsn_snapshot   TEXT,
    qty_milli      INTEGER NOT NULL,
    rate_paise     INTEGER NOT NULL,
    discount_paise INTEGER NOT NULL DEFAULT 0,
    gst_rate_bp    INTEGER NOT NULL,
    cess_rate_bp   INTEGER NOT NULL DEFAULT 0,
    taxable_paise  INTEGER NOT NULL,
    cgst_paise     INTEGER NOT NULL,
    sgst_paise     INTEGER NOT NULL,
    igst_paise     INTEGER NOT NULL,
    cess_paise     INTEGER NOT NULL,
    total_paise    INTEGER NOT NULL
  );
  CREATE INDEX invoice_lines_invoice_idx ON invoice_lines(invoice_id);

  -- Stock on hand is SUM(qty_milli). Never stored as a column, never synced
  -- as a value: two devices offline can both sell the last unit, and the
  -- truth is the sum of the movements, not either device's opinion.
  CREATE TABLE stock_movements (
    id         TEXT PRIMARY KEY,
    item_id    TEXT NOT NULL,
    qty_milli  INTEGER NOT NULL,
    reason     TEXT NOT NULL,
    ref_id     TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX stock_movements_item_idx ON stock_movements(item_id);

  -- Outgoing mutation queue. mutation_id is the idempotency key the server
  -- dedupes on, so a retry after a dropped response costs nothing.
  CREATE TABLE outbox (
    mutation_id  TEXT PRIMARY KEY,
    entity       TEXT NOT NULL,
    entity_id    TEXT NOT NULL,
    op           TEXT NOT NULL,
    payload      TEXT NOT NULL,
    base_version INTEGER,
    created_at   TEXT NOT NULL,
    attempts     INTEGER NOT NULL DEFAULT 0,
    last_error   TEXT
  );
  CREATE INDEX outbox_order_idx ON outbox(created_at);

  -- One row. Holds who we are and how far through the server's feed we have read.
  CREATE TABLE sync_state (
    id            INTEGER PRIMARY KEY CHECK (id = 1),
    business_id   TEXT,
    device_id     TEXT,
    counter_code  TEXT,
    last_seq      INTEGER NOT NULL DEFAULT 0,
    last_synced_at TEXT
  );
  INSERT INTO sync_state (id) VALUES (1);

  -- Next invoice number for this device, per financial year. The device owns
  -- its own series (INV/C1/2526/0001), so it never needs the network to bill.
  CREATE TABLE invoice_series (
    fin_year  TEXT PRIMARY KEY,
    next_no   INTEGER NOT NULL DEFAULT 1
  );
  `,
];
