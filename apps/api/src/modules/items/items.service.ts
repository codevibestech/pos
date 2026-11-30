import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import { writeTenantResource } from "../../db/resource-mutations.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { z } from "zod";
import { stockMovements } from "../../db/schema/ledger.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { items } from "../../db/schema/items.ts";
import { withTenant } from "../../db/tenant.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import {
  createItemSchema,
  updateItemSchema,
  deleteItemSchema,
  itemResponseSchema,
  itemSchema,
  type DeleteItemRequest,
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

/** Compatibility for older create/update callers: the exact normalized intent has
 * a stable UUIDv8 identity. No clocks/randomness and no shared client state. */
function itemMutationId(
  ctx: RequestContext,
  operation: string,
  id: string,
  request: object,
  explicit?: string,
) {
  if (explicit) return explicit.toLowerCase();
  const hash = mutationRequestHash({
    namespace: "legacy-item-mutation.v1",
    businessId: ctx.businessId,
    actorId: ctx.userId,
    operation,
    id,
    request,
  });
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}
function serializeItem(row: typeof items.$inferSelect) {
  return itemSchema.parse({
    ...row,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
  });
}
function itemResult(row: typeof items.$inferSelect, op: "create" | "update") {
  const item = serializeItem(row);
  return {
    response: { item },
    events: [{ entity: "item", entityId: item.id, op, version: item.version, payload: item }],
  };
}

export function listItems(ctx: RequestContext) {
  return withTenant(ctx.businessId, (tx) => tx.select().from(items).where(isNull(items.deletedAt)));
}

export function createItem(ctx: RequestContext, input: CreateItemInput) {
  const { mutationId, ...values } = createItemSchema.parse(input);
  const request = {
    ...values,
    mutationId: itemMutationId(ctx, "item.create.v1", values.id, values, mutationId),
  };
  return writeTenantResource(
    ctx,
    "item.create.v1",
    values.id,
    request,
    itemResponseSchema,
    async (tx) => {
      await requireActiveItemCategory(tx, values.categoryId);
      await checkSku(tx, values.sku, values.id);
      if (values.type === "service" && values.lowStockAtMilli != null)
        throw badRequest("Services do not track low stock");
      checkAlternativeUnit(values.type, values.unit, values.alternativeUnit);
      await checkTracking(tx, values.type, values.tracking);
      const tracking =
        values.tracking.mode === "batch"
          ? {
              mode: "batch" as const,
              batches: values.tracking.batches.map((batch) => ({
                ...batch,
                createdAt: new Date().toISOString(),
                archivedAt: null,
              })),
            }
          : values.tracking;
      const [row] = await tx
        .insert(items)
        .values({
          ...values,
          tracking,
          businessId: ctx.businessId,
          priceIsInclusive: values.priceIsInclusive ? 1 : 0,
          lowStockAtMilli: values.lowStockAtMilli ?? null,
        })
        .onConflictDoNothing({ target: items.id })
        .returning();

      if (!row) throw conflict("Item ID is unavailable");

      return itemResult(row, "create");
    },
  );
}

export function updateItem(ctx: RequestContext, itemId: string, input: UpdateItemInput) {
  const { mutationId, ...values } = updateItemSchema.parse(input);
  const request = {
    ...values,
    mutationId: itemMutationId(ctx, "item.update.v1", itemId, values, mutationId),
  };
  const { baseVersion, priceIsInclusive, ...rest } = values;
  return writeTenantResource(
    ctx,
    "item.update.v1",
    itemId,
    request,
    itemResponseSchema,
    async (tx) => {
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
          .where(
            and(eq(stockMovements.itemId, itemId), sql`${stockMovements.serialId} is not null`),
          )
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

      return itemResult(row, "update");
    },
  );
}

/** Soft delete. The row stays: invoices reference it, and sync needs a tombstone. */
export function deleteItem(ctx: RequestContext, itemId: string, input: DeleteItemRequest) {
  const { mutationId, ...values } = deleteItemSchema.parse(input);
  const request = {
    ...values,
    mutationId: itemMutationId(ctx, "item.delete.v1", itemId, values, mutationId),
  };
  return writeTenantResource(ctx, "item.delete.v1", itemId, request, z.null(), async (tx) => {
    const [current] = await tx.select().from(items).where(eq(items.id, itemId));
    if (!current || current.deletedAt) throw notFound("Item not found");
    if (current.version !== values.baseVersion)
      throw conflict("Item changed on the server; reload before deleting");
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
      .set({ deletedAt: new Date(), updatedAt: new Date(), version: sql`${items.version} + 1` })
      .where(
        and(eq(items.id, itemId), eq(items.version, values.baseVersion), isNull(items.deletedAt)),
      )
      .returning();
    if (!row) throw conflict("Item changed while deleting");
    return {
      response: null,
      events: [{ entity: "item", entityId: row.id, op: "delete", version: row.version }],
    };
  });
}
