import { MAIN_GODOWN, type PostedTransactionLine } from "@pos/contracts";
import { QTY_SCALE } from "@pos/domain";
import { and, eq, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { stockMovements } from "../../db/schema/ledger.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict } from "../../http/errors.ts";

export async function serialStock(tx: Tx, itemId: string, serialId?: string) {
  return tx
    .select({
      serialId: stockMovements.serialId,
      godownId: stockMovements.godownId,
      qty: sql<string>`sum(${stockMovements.qtyMilli})::text`,
      latest: sql<string>`max(coalesce(${stockMovements.effectiveDate},
      (${stockMovements.createdAt} at time zone 'Asia/Kolkata')::date))::text`,
    })
    .from(stockMovements)
    .where(
      and(
        eq(stockMovements.itemId, itemId),
        serialId
          ? eq(stockMovements.serialId, serialId)
          : sql`${stockMovements.serialId} is not null`,
      ),
    )
    .groupBy(stockMovements.serialId, stockMovements.godownId);
}

export async function postSerialStock(
  tx: Tx,
  ctx: RequestContext,
  itemId: string,
  selected: NonNullable<PostedTransactionLine["serialSelections"]>,
  refId: string,
  date: string,
  reason: string,
  direction: number,
) {
  const movements = [];
  for (const selection of selected) {
    const godownId = selection.godownId === MAIN_GODOWN ? null : selection.godownId;
    const rows = await serialStock(tx, itemId, selection.serialId);
    if (rows.some((row) => row.latest > date))
      throw conflict("Date precedes the latest movement for this serial");
    const total = rows.reduce((sum, row) => sum + BigInt(row.qty), 0n);
    const local = BigInt(rows.find((row) => row.godownId === godownId)?.qty ?? 0);
    if (direction < 0 && (total !== BigInt(QTY_SCALE) || local !== BigInt(QTY_SCALE)))
      throw conflict("Selected serial is unavailable at this godown");
    if (direction > 0 && total !== 0n) throw conflict("Serial is already in stock");
    if (direction > 0 || reason === "sale") {
      if (godownId) {
        const [active] = await tx
          .select({ id: godowns.id })
          .from(godowns)
          .where(and(eq(godowns.id, godownId), isNull(godowns.archivedAt)));
        if (!active) throw badRequest("Choose an active godown in this business");
      }
    }
    const [saved] = await tx
      .insert(stockMovements)
      .values({
        id: uuidv7(),
        businessId: ctx.businessId,
        itemId,
        serialId: selection.serialId,
        godownId,
        qtyMilli: direction * QTY_SCALE,
        effectiveDate: date,
        reason,
        refId,
      })
      .returning();
    movements.push({
      id: saved!.id,
      itemId,
      serialId: selection.serialId,
      godownId: selection.godownId,
      qtyMilli: saved!.qtyMilli,
      reason,
      refId,
      date,
      note: null,
      createdAt: saved!.createdAt.toISOString(),
    });
  }
  return movements;
}
