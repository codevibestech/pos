import { and, eq, inArray, sql } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { stockMovements } from "../schema/ledger.ts";
export function readInvoiceAvailability(tx: Tx, businessId: string, itemIds: string[]) {
  return tx
    .select({
      itemId: stockMovements.itemId,
      godownId: stockMovements.godownId,
      batchId: stockMovements.batchId,
      serialId: stockMovements.serialId,
      quantity: sql<string>`sum(${stockMovements.qtyMilli})::text`,
      latestDate: sql<
        string | null
      >`max(coalesce(${stockMovements.effectiveDate}, (${stockMovements.createdAt} at time zone 'Asia/Kolkata')::date))::text`,
    })
    .from(stockMovements)
    .where(and(eq(stockMovements.businessId, businessId), inArray(stockMovements.itemId, itemIds)))
    .groupBy(
      stockMovements.itemId,
      stockMovements.godownId,
      stockMovements.batchId,
      stockMovements.serialId,
    );
}
