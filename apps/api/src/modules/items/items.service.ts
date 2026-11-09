import { and, eq, isNull, sql } from "drizzle-orm";

import { appendSyncLog } from "../../db/sync.ts";
import { lockManagedBusiness } from "../../db/queries/manage-users.ts";
import { stockMovements } from "../../db/schema/ledger.ts";
import { items } from "../../db/schema/items.ts";
import { withTenant } from "../../db/tenant.ts";
import { conflict, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import type { CreateItemInput, UpdateItemInput } from "@pos/contracts";

/**
 * This module is the pattern every other one copies:
 *   1. all work inside withTenant, using `tx` and never `db`
 *   2. every write appends a sync_log row in the SAME transaction
 *   3. updates check baseVersion so a stale client cannot clobber a newer edit
 *   4. deletes are soft
 */

export function listItems(ctx: RequestContext) {
  return withTenant(ctx.businessId, (tx) =>
    tx.select().from(items).where(isNull(items.deletedAt)),
  );
}

export function createItem(ctx: RequestContext, input: CreateItemInput) {
  return withTenant(ctx.businessId, async (tx) => {
    const [row] = await tx
      .insert(items)
      .values({
        ...input,
        businessId: ctx.businessId,
        priceIsInclusive: input.priceIsInclusive ? 1 : 0,
        lowStockAtMilli: input.lowStockAtMilli ?? null,
      })
      .returning();

    if (!row) throw new Error("insert returned no row");

    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      entity: "item",
      entityId: row.id,
      op: "create",
      version: row.version,
      payload: row,
      deviceId: ctx.deviceId,
    });

    return row;
  });
}

export function updateItem(ctx: RequestContext, itemId: string, input: UpdateItemInput) {
  const { baseVersion, priceIsInclusive, ...rest } = input;

  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    const [current] = await tx.select().from(items).where(eq(items.id, itemId));
    if (!current || current.deletedAt) throw notFound("Item not found");

    // Someone edited this since the client last read it. Do not merge silently.
    if (current.version !== baseVersion) {
      throw conflict(`Item changed on the server (version ${current.version})`);
    }

    if (rest.unit !== undefined && rest.unit !== current.unit) {
      const [movement] = await tx.select({ id: stockMovements.id }).from(stockMovements)
        .where(eq(stockMovements.itemId, itemId)).limit(1);
      if (movement) throw conflict("Primary unit cannot change after stock activity");
    }

    const [row] = await tx
      .update(items)
      .set({
        ...rest,
        ...(priceIsInclusive === undefined ? {} : { priceIsInclusive: priceIsInclusive ? 1 : 0 }),
        version: sql`${items.version} + 1`,
        updatedAt: new Date(),
      })
      .where(and(eq(items.id, itemId), eq(items.version, baseVersion)))
      .returning();

    if (!row) throw conflict("Item changed while updating");

    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      entity: "item",
      entityId: row.id,
      op: "update",
      version: row.version,
      payload: row,
      deviceId: ctx.deviceId,
    });

    return row;
  });
}

/** Soft delete. The row stays: invoices reference it, and sync needs a tombstone. */
export function deleteItem(ctx: RequestContext, itemId: string) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    const [stock] = await tx.select({ godownId: stockMovements.godownId }).from(stockMovements)
      .where(eq(stockMovements.itemId, itemId)).groupBy(stockMovements.godownId)
      .having(sql`sum(${stockMovements.qtyMilli}) <> 0`).limit(1);
    if (stock) throw conflict("Reconcile stock at every godown before deleting this item");
    const [row] = await tx
      .update(items)
      .set({ deletedAt: new Date(), version: sql`${items.version} + 1` })
      .where(and(eq(items.id, itemId), isNull(items.deletedAt)))
      .returning();

    if (!row) throw notFound("Item not found");

    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      entity: "item",
      entityId: row.id,
      op: "delete",
      version: row.version,
      deviceId: ctx.deviceId,
    });

    return row;
  });
}
