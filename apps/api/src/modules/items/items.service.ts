import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { appendSyncLog } from "../../db/sync.ts";
import { lockManagedBusiness } from "../../db/queries/manage-users.ts";
import { stockMovements } from "../../db/schema/ledger.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { items } from "../../db/schema/items.ts";
import { withTenant } from "../../db/tenant.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import {
  itemAlternativeUnitError,
  MAIN_GODOWN,
  type ItemTracking,
  type CreateItemInput,
  type UpdateItemInput,
} from "@pos/contracts";
import type { Tx } from "../../db/client.ts";
import { requireActiveItemCategory } from "./item-categories.service.ts";

async function checkSku(tx: Tx, sku: string | null | undefined, itemId: string) {
  if (!sku) return;
  const [existing] = await tx
    .select({ id: items.id })
    .from(items)
    .where(and(isNull(items.deletedAt), sql`lower(${items.sku}) = lower(${sku})`));
  if (existing && existing.id !== itemId) throw conflict("An active item already has this SKU");
}

function checkAlternativeUnit(
  type: CreateItemInput["type"],
  unit: string,
  alternativeUnit: CreateItemInput["alternativeUnit"],
) {
  const error = itemAlternativeUnitError(type, unit, alternativeUnit);
  if (error) throw badRequest(error);
}

async function checkTracking(tx: Tx, type: CreateItemInput["type"], tracking: ItemTracking) {
  if (tracking.mode === "none") return;
  if (type === "service") throw badRequest("Services cannot use batch or serial tracking");
  const godownIds =
    tracking.mode === "batch"
      ? tracking.batches.flatMap((batch) => batch.openingAllocations.map((row) => row.godownId))
      : tracking.serials.map((row) => row.openingGodownId);
  const requested = [...new Set(godownIds)].filter((id) => id !== MAIN_GODOWN);
  if (!requested.length) return;
  const locations = await tx
    .select({ archivedAt: godowns.archivedAt })
    .from(godowns)
    .where(inArray(godowns.id, requested));
  if (locations.length !== requested.length) throw notFound("Godown not found");
  if (locations.some(({ archivedAt }) => archivedAt !== null)) throw conflict("Godown is archived");
}

/**
 * This module is the pattern every other one copies:
 *   1. all work inside withTenant, using `tx` and never `db`
 *   2. every write appends a sync_log row in the SAME transaction
 *   3. updates check baseVersion so a stale client cannot clobber a newer edit
 *   4. deletes are soft
 */

export function listItems(ctx: RequestContext) {
  return withTenant(ctx.businessId, (tx) => tx.select().from(items).where(isNull(items.deletedAt)));
}

export function createItem(ctx: RequestContext, input: CreateItemInput) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireActiveItemCategory(tx, input.categoryId);
    await checkSku(tx, input.sku, input.id);
    if (input.type === "service" && input.lowStockAtMilli != null)
      throw badRequest("Services do not track low stock");
    checkAlternativeUnit(input.type, input.unit, input.alternativeUnit);
    await checkTracking(tx, input.type, input.tracking);
    const tracking =
      input.tracking.mode === "batch"
        ? {
            mode: "batch" as const,
            batches: input.tracking.batches.map((batch) => ({
              ...batch,
              createdAt: new Date().toISOString(),
              archivedAt: null,
            })),
          }
        : input.tracking;
    const [row] = await tx
      .insert(items)
      .values({
        ...input,
        tracking,
        businessId: ctx.businessId,
        priceIsInclusive: input.priceIsInclusive ? 1 : 0,
        lowStockAtMilli: input.lowStockAtMilli ?? null,
      })
      .onConflictDoNothing({ target: items.id })
      .returning();

    if (!row) throw conflict("Item ID is unavailable");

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

    if (rest.type !== undefined && rest.type !== current.type)
      throw conflict("Item type is fixed after creation");
    if (current.type === "service" && rest.lowStockAtMilli != null)
      throw badRequest("Services do not track low stock");
    await requireActiveItemCategory(tx, rest.categoryId);
    await checkSku(tx, rest.sku, itemId);
    checkAlternativeUnit(
      current.type,
      rest.unit ?? current.unit,
      rest.alternativeUnit === undefined ? current.alternativeUnit : rest.alternativeUnit,
    );

    const enablesTracking =
      rest.tracking !== undefined && rest.tracking.mode !== current.tracking.mode;
    if (enablesTracking && current.tracking.mode !== "none")
      throw conflict("An existing batch or serial tracking mode cannot change");

    if (enablesTracking || (rest.unit !== undefined && rest.unit !== current.unit)) {
      const [movement] = await tx
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(eq(stockMovements.itemId, itemId))
        .limit(1);
      if (movement)
        throw conflict(
          enablesTracking
            ? "Tracking cannot be enabled after stock activity"
            : "Primary unit cannot change after stock activity",
        );
    }

    if (rest.tracking?.mode === "batch") {
      const oldBatches = current.tracking.mode === "batch" ? current.tracking.batches : [];
      const [posted] = await tx
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(and(eq(stockMovements.itemId, itemId), sql`${stockMovements.batchId} is not null`))
        .limit(1);
      if (posted || oldBatches.some((batch) => batch.archivedAt))
        throw conflict("Use the batch endpoints to change posted or archived batches");
      const now = new Date().toISOString();
      rest.tracking.batches = rest.tracking.batches.map((batch) => ({
        ...batch,
        createdAt: oldBatches.find((old) => old.id === batch.id)?.createdAt ?? now,
        archivedAt: null,
      }));
    }
    if (rest.tracking?.mode === "serial" && current.tracking.mode === "serial") {
      const incoming = rest.tracking.serials;
      const [changedPostedSerial] = await tx
        .select({ id: stockMovements.id })
        .from(stockMovements)
        .where(and(eq(stockMovements.itemId, itemId), sql`${stockMovements.serialId} is not null`))
        .limit(1);
      if (
        changedPostedSerial &&
        current.tracking.serials.some((serial) => {
          const next = incoming.find((row) => row.id === serial.id);
          return (
            !next ||
            next.number !== serial.number ||
            next.openingGodownId !== serial.openingGodownId
          );
        })
      )
        throw conflict("Retain existing serial identities and opening locations after posting");
    }
    if (rest.tracking !== undefined) await checkTracking(tx, current.type, rest.tracking);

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
    const [stock] = await tx
      .select({ godownId: stockMovements.godownId })
      .from(stockMovements)
      .where(eq(stockMovements.itemId, itemId))
      .groupBy(stockMovements.godownId)
      .having(sql`sum(${stockMovements.qtyMilli}) <> 0`)
      .limit(1);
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
