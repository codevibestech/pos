import { date, foreignKey, index, pgTable, text, uuid, varchar } from "drizzle-orm/pg-core";
import { godowns } from "./godowns.ts";
import { businessId, createdAt, id, paise, qtyMilli } from "./_shared.ts";

/**
 * Stock movements. APPEND-ONLY.
 *
 * Stock on hand is SUM(qty_milli) per item — it is never stored as a column
 * and never synced as a value. Two devices offline can both sell the last unit;
 * that is true of a physical shop too. Let it happen, then surface the negative
 * balance for the user to reconcile. Do not build distributed locking for it.
 */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    businessId: businessId(),
    itemId: uuid("item_id").notNull(),
    // NULL is the permanent Main Godown, including pre-migration movements.
    godownId: uuid("godown_id"),
    batchId: uuid("batch_id"),
    serialId: uuid("serial_id"),
    effectiveDate: date("effective_date"),
    note: text("note"),
    /** Signed: negative for a sale, positive for a purchase or return. */
    qtyMilli: qtyMilli("qty_milli").notNull(),
    reason: varchar("reason", { length: 24 }).notNull(),
    refId: uuid("ref_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_item_idx").on(t.businessId, t.itemId),
    index("stock_movements_serial_idx").on(t.businessId, t.itemId, t.serialId),
    index("stock_movements_batch_idx").on(t.businessId, t.itemId, t.batchId),
    index("stock_movements_godown_idx").on(t.businessId, t.godownId, t.itemId),
    foreignKey({
      columns: [t.businessId, t.godownId],
      foreignColumns: [godowns.businessId, godowns.id],
    }),
  ],
);

/**
 * Double-entry ledger. APPEND-ONLY, enforced by a trigger in
 * drizzle/manual/0001_rls.sql — no UPDATE, no DELETE, ever.
 *
 * A party balance is the sum of its entries. Cancelling an invoice writes a
 * reversal entry; it never edits or removes the original.
 */
export const ledgerEntries = pgTable(
  "ledger_entries",
  {
    id: id(),
    businessId: businessId(),
    partyId: uuid("party_id"),
    /** Positive increases what the party owes us, negative decreases it. */
    amountPaise: paise("amount_paise").notNull(),
    kind: varchar("kind", { length: 24 }).notNull(),
    refId: uuid("ref_id"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("ledger_party_idx").on(t.businessId, t.partyId)],
);
