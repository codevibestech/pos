import assert from "node:assert/strict";
import pg from "pg";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const client = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  enableChannelBinding: true,
  connectionTimeoutMillis: 15000,
});
try {
  await client.connect();
  const {
    rows: [role],
  } = await client.query(
    "SELECT current_user role, rolsuper, rolbypassrls FROM pg_roles WHERE rolname=current_user",
  );
  assert.equal(role.rolsuper, false);
  assert.equal(role.rolbypassrls, false);
  // Neon terminates TLS at its proxy; inspect the client's verified TLS socket,
  // not pg_stat_ssl for an internal proxy-to-compute connection.
  assert.equal(client.connection.stream.encrypted, true);
  assert.equal(client.connection.stream.authorized, true);
  const tenantTables = [
    "businesses",
    "devices",
    "parties",
    "party_definitions",
    "party_opening_entries",
    "items",
    "item_pricing",
    "invoice_revisions",
    "item_categories",
    "business_item_settings",
    "invoices",
    "invoice_lines",
    "stock_movements",
    "godowns",
    "ledger_entries",
    "sync_log",
    "sync_counters",
    "applied_mutations",
    "business_invoice_settings",
    "business_online_stores",
    "online_orders",
    "online_shoppers",
    "online_shopper_attempts",
    "bank_accounts",
    "bank_opening_entries",
    "user_invitations",
    "user_activities",
    "posted_transactions",
    "transaction_cancellations",
    "payment_allocations",
  ];
  const { rows } = await client.query(
    "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[])",
    [tenantTables],
  );
  assert.equal(rows.length, tenantTables.length);
  assert.ok(rows.every((row) => row.relrowsecurity && row.relforcerowsecurity));
  // Transaction-scoped state works through Neon's pooled endpoint. No public
  // application data is created by this check, including on production.
  await client.query("BEGIN");
  await client.query(
    "SELECT set_config('app.business_id','00000000-0000-0000-0000-000000000001',true)",
  );
  await client.query("CREATE TEMP TABLE pos_neon_smoke(value integer) ON COMMIT DROP");
  await client.query("INSERT INTO pos_neon_smoke(value) VALUES(42)");
  assert.equal((await client.query("SELECT value FROM pos_neon_smoke")).rows[0].value, 42);
  await client.query("ROLLBACK");
  assert.equal(
    (await client.query("SELECT count(*)::int n FROM business_invoice_settings")).rows[0].n,
    0,
  );
  assert.equal((await client.query("SELECT count(*)::int n FROM item_pricing")).rows[0].n, 0);
  assert.equal((await client.query("SELECT count(*)::int n FROM invoice_revisions")).rows[0].n, 0);
  const {
    rows: [orderScope],
  } = await client.query(`SELECT
    (SELECT count(*)::int FROM business_online_stores) AS stores,
    (SELECT count(*)::int FROM online_orders) AS orders,
    (SELECT count(*)::int FROM online_shoppers) AS shoppers,
    (SELECT count(*)::int FROM online_shopper_attempts) AS attempts,
    EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.online_orders'::regclass
      AND tgname = 'online_orders_history_guard' AND tgenabled = 'O') AS history_guard`);
  assert.deepEqual(orderScope, {
    stores: 0,
    orders: 0,
    shoppers: 0,
    attempts: 0,
    history_guard: true,
  });
  console.log(
    JSON.stringify({
      database: "Neon",
      role: role.role,
      bypassRls: false,
      tls: true,
      forcedRlsTables: rows.length,
      pooledTransactionReadWrite: "passed and rolled back",
      tenantlessRead: "zero rows",
    }),
  );
} finally {
  await client.end();
}
