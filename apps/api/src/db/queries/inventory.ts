import { asc, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { items } from "../schema/items.ts";
import { stockMovements } from "../schema/ledger.ts";

export function selectInventoryItems(tx: Tx) {
  const totals = tx.select({
    itemId: stockMovements.itemId,
    quantity: sql<string>`sum(${stockMovements.qtyMilli})::text`.as("quantity"),
  }).from(stockMovements).groupBy(stockMovements.itemId).as("totals");

  return tx.select({
    item: items,
    quantity: sql<string>`coalesce(${totals.quantity}, '0')`,
  }).from(items)
    .leftJoin(totals, eq(items.id, totals.itemId))
    .where(isNull(items.deletedAt))
    .orderBy(asc(items.name), asc(items.id));
}
