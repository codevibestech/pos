-- Run AFTER drizzle-kit's generated migration creates the tables.
--
-- drizzle-kit does not manage RLS policies or triggers, so this file is
-- hand-written and versioned. Apply it with:
--     psql "$DATABASE_URL" -f drizzle/manual/0001_rls_and_append_only.sql
--
-- Everything here fails closed. If app.business_id is not set,
-- current_setting(...) returns NULL, the comparison is NULL, and no row
-- matches. A query that escapes withTenant sees nothing rather than everything.

---------------------------------------------------------------------------
-- 1. Tenant isolation
---------------------------------------------------------------------------

DO $rls$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'devices', 'parties', 'items', 'invoices', 'invoice_lines',
    'stock_movements', 'ledger_entries', 'sync_log', 'sync_counters',
    'applied_mutations'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    -- FORCE applies the policy to the table owner too. Without it, an app
    -- connecting as the owner bypasses RLS entirely and the policy is decorative.
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    -- USING covers SELECT/UPDATE/DELETE; WITH CHECK covers INSERT/UPDATE, so a
    -- row cannot be written under another business's id either.
    EXECUTE format($p$
      CREATE POLICY tenant_isolation ON %I
        USING (business_id = current_setting('app.business_id', true)::uuid)
        WITH CHECK (business_id = current_setting('app.business_id', true)::uuid)
    $p$, t);
  END LOOP;
END
$rls$;

-- businesses keys on id, not business_id.
ALTER TABLE businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE businesses FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON businesses;
CREATE POLICY tenant_isolation ON businesses
  USING (id = current_setting('app.business_id', true)::uuid)
  WITH CHECK (id = current_setting('app.business_id', true)::uuid);

---------------------------------------------------------------------------
-- 2. Append-only tables
---------------------------------------------------------------------------
-- Invoices and ledger entries are legal records. Cancelling writes a reversal
-- row that points at the original via reverses_id; the original is never
-- edited or removed. The database enforces this so a future bug, a future
-- migration, or a confident LLM cannot quietly break it.

CREATE OR REPLACE FUNCTION forbid_mutation() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION
    'append-only table: % on % is not permitted. Write a reversal row instead.',
    TG_OP, TG_TABLE_NAME;
END;
$fn$ LANGUAGE plpgsql;

DO $ao$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'invoices', 'invoice_lines', 'stock_movements', 'ledger_entries', 'sync_log'
  ] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_append_only', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I
         FOR EACH ROW EXECUTE FUNCTION forbid_mutation()',
      t || '_append_only', t);
  END LOOP;
END
$ao$;

---------------------------------------------------------------------------
-- 3. Every business gets a sync counter
---------------------------------------------------------------------------
-- appendSyncLog treats a missing counter row as a hard error, because a
-- business whose writes silently stop reaching other devices is far worse than
-- a failed request. Creating it with the business removes that whole class of bug.

CREATE OR REPLACE FUNCTION create_sync_counter() RETURNS trigger AS $fn$
BEGIN
  INSERT INTO sync_counters (business_id, seq) VALUES (NEW.id, 0)
  ON CONFLICT (business_id) DO NOTHING;
  RETURN NEW;
END;
$fn$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS businesses_sync_counter ON businesses;
CREATE TRIGGER businesses_sync_counter
  AFTER INSERT ON businesses
  FOR EACH ROW EXECUTE FUNCTION create_sync_counter();

-- Backfill anything created before this migration.
INSERT INTO sync_counters (business_id, seq)
SELECT id, 0 FROM businesses
ON CONFLICT (business_id) DO NOTHING;

---------------------------------------------------------------------------
-- Note on signup
---------------------------------------------------------------------------
-- Creating a business cannot run inside withTenant, because the tenant does not
-- exist yet. Signup is the one system-level path: it must run with
-- app.business_id set to the new id, or through a role that is exempt from
-- these policies. Do not widen the policies to accommodate it.
