/**
 * Integration tests for the three guarantees the whole backend rests on.
 *
 * These need a real Postgres with the schema and drizzle/manual/*.sql applied:
 *
 *     docker compose up -d
 *     pnpm db:migrate
 *     psql "$DATABASE_URL" -f drizzle/manual/0001_rls_and_append_only.sql
 *     DATABASE_URL=... JWT_SECRET=$(openssl rand -base64 32) pnpm test
 *
 * Without DATABASE_URL they skip rather than fail, so `pnpm test` stays green
 * on a machine with no database. Imports are dynamic so nothing connects when
 * they are skipped.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { uuidv7 } from "uuidv7";

const configured = Boolean(process.env.DATABASE_URL);
const opts = { skip: configured ? false : "set DATABASE_URL to run integration tests" };

after(async () => {
  if (configured) await (await import("./client.ts")).closeDb();
});

test("RLS hides another business's rows", opts, async () => {
  const { withTenant } = await import("./tenant.ts");
  const { items } = await import("./schema/items.ts");
  const { db } = await import("./client.ts");
  const { businesses } = await import("./schema/businesses.ts");
  const { sql } = await import("drizzle-orm");

  const a = uuidv7();
  const b = uuidv7();

  // Signup is the one system-level path: the tenant must be set to the new id.
  for (const id of [a, b]) {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.business_id', ${id}, true)`);
      await tx.insert(businesses).values({ id, name: `biz ${id}`, stateCode: 29 });
    });
  }

  const itemId = uuidv7();
  await withTenant(a, (tx) =>
    tx.insert(items).values({ id: itemId, businessId: a, name: "Parle-G 100g" }),
  );

  const fromA = await withTenant(a, (tx) => tx.select().from(items));
  const fromB = await withTenant(b, (tx) => tx.select().from(items));

  assert.equal(fromA.length, 1, "business A sees its own item");
  assert.equal(fromB.length, 0, "business B must not see business A's item");
});

test("sync_log seq increases monotonically per business", opts, async () => {
  const { withTenant } = await import("./tenant.ts");
  const { appendSyncLog } = await import("./sync.ts");
  const { db } = await import("./client.ts");
  const { businesses } = await import("./schema/businesses.ts");
  const { sql } = await import("drizzle-orm");

  const biz = uuidv7();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${biz}, true)`);
    await tx.insert(businesses).values({ id: biz, name: "seq test", stateCode: 29 });
  });

  const seqs: number[] = [];
  for (let i = 0; i < 3; i++) {
    seqs.push(
      await withTenant(biz, (tx) =>
        appendSyncLog(tx, {
          businessId: biz,
          entity: "item",
          entityId: uuidv7(),
          op: "create",
        }),
      ),
    );
  }

  assert.deepEqual(seqs, [1, 2, 3]);
});

test("append-only trigger rejects UPDATE on ledger_entries", opts, async () => {
  const { withTenant } = await import("./tenant.ts");
  const { ledgerEntries } = await import("./schema/ledger.ts");
  const { db } = await import("./client.ts");
  const { businesses } = await import("./schema/businesses.ts");
  const { eq, sql } = await import("drizzle-orm");

  const biz = uuidv7();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${biz}, true)`);
    await tx.insert(businesses).values({ id: biz, name: "ledger test", stateCode: 29 });
  });

  const entryId = uuidv7();
  await withTenant(biz, (tx) =>
    tx.insert(ledgerEntries).values({
      id: entryId,
      businessId: biz,
      amountPaise: 118_100,
      kind: "invoice",
    }),
  );

  await assert.rejects(
    () =>
      withTenant(biz, (tx) =>
        tx.update(ledgerEntries).set({ amountPaise: 1 }).where(eq(ledgerEntries.id, entryId)),
      ),
    /append-only/,
    "the database must refuse to mutate a ledger entry",
  );
});
