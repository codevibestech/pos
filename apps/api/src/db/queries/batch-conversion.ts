import { and, eq, isNotNull } from "drizzle-orm";
import type { Tx } from "../client.ts";
import { stockMovements } from "../schema/ledger.ts";

export const batchConversionReason = "batch_conversion";

/** The first conversion's incoming rows permanently identify the destination batch. */
export async function readBatchConversion(tx: Tx, businessId: string, itemId: string) {
  const [conversion] = await tx
    .select({ batchId: stockMovements.batchId, date: stockMovements.effectiveDate })
    .from(stockMovements)
    .where(and(
      eq(stockMovements.businessId, businessId),
      eq(stockMovements.itemId, itemId),
      eq(stockMovements.reason, batchConversionReason),
      isNotNull(stockMovements.batchId),
    ))
    .limit(1);
  return conversion;
}
