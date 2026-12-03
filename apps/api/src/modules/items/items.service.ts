import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { writeTenantResource } from "../../db/resource-mutations.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { z } from "zod";
import { stockMovements } from "../../db/schema/ledger.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { items } from "../../db/schema/items.ts";
import { invoiceLines } from "../../db/schema/invoices.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { withTenant } from "../../db/tenant.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";
import type { RequestContext } from "../../http/context.ts";
import {
  createItemSchema,
  updateItemSchema,
  deleteItemSchema,
  restoreItemSchema,
  itemResponseSchema,
  itemSchema,
  type DeleteItemRequest,
  type RestoreItemRequest,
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
export function serializeItem(row: typeof items.$inferSelect) {
  return itemSchema.parse({
    ...row,
    salePriceIncludesTax: row.priceIsInclusive === 1,
    purchasePriceIncludesTax: row.purchasePriceIncludesTax ?? (row.priceIsInclusive === 1),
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
  return withTenant(ctx.businessId, async (tx) =>
    (await tx.select().from(items).where(isNull(items.deletedAt))).map(serializeItem),
  );
}

async function hasStockActivity(tx: Tx, businessId: string, itemId: string) {
  const [movement] = await tx.select({ id: stockMovements.id }).from(stockMovements)
    .where(and(eq(stockMovements.businessId, businessId), eq(stockMovements.itemId, itemId))).limit(1);
  return Boolean(movement);
}

async function hasInvoiceActivity(tx: Tx, businessId: string, itemId: string) {
  const [line] = await tx.select({ id: invoiceLines.id }).from(invoiceLines)
    .where(and(eq(invoiceLines.businessId, businessId), eq(invoiceLines.itemId, itemId))).limit(1);
  return Boolean(line);
}

export function readItemActivity(ctx: RequestContext, itemId: string) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    const [item] = await tx.select({ id: items.id }).from(items)
      .where(and(eq(items.id, itemId), isNull(items.deletedAt)));
    if (!item) throw notFound("Item not found");
    return {
      hasStockActivity: await hasStockActivity(tx, ctx.businessId, itemId),
      hasInvoiceActivity: await hasInvoiceActivity(tx, ctx.businessId, itemId),
    };
  });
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
      if (values.type === "service" && values.mrpPaise != null)
        throw badRequest("MRP is only supported for products");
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
      const { priceIsInclusive, salePriceIncludesTax, purchasePriceIncludesTax, ...fields } = values;
      const [row] = await tx
        .insert(items)
        .values({
          ...fields,
          tracking,
          businessId: ctx.businessId,
          priceIsInclusive: (salePriceIncludesTax ?? priceIsInclusive) ? 1 : 0,
          purchasePriceIncludesTax: purchasePriceIncludesTax ?? priceIsInclusive,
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
  const { baseVersion, priceIsInclusive, salePriceIncludesTax, purchasePriceIncludesTax, ...rest } = values;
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

      const type = rest.type ?? current.type;
      const changesType = type !== current.type;
      const changesUnit = rest.unit !== undefined && rest.unit !== current.unit;
      const tracking = rest.tracking ?? current.tracking;
      const lowStockAtMilli =
        rest.lowStockAtMilli === undefined ? current.lowStockAtMilli : rest.lowStockAtMilli;

      if (changesType && current.tracking.mode !== "none")
        throw conflict("Item type cannot change once batch or serial tracking is enabled");
      if (type === "service" && lowStockAtMilli != null)
        throw badRequest("Services do not track low stock; clear the low-stock threshold");
      const mrpToValidate = changesType && rest.mrpPaise === undefined ? current.mrpPaise : rest.mrpPaise;
      if (type === "service" && mrpToValidate != null)
        throw badRequest("MRP is only supported for products; clear MRP before switching to a service");
      if (type === "service" && tracking.mode !== "none")
        throw badRequest("Services cannot use batch or serial tracking");
      await requireActiveItemCategory(tx, rest.categoryId);
      await checkSku(tx, rest.sku, itemId);
      checkAlternativeUnit(
        type,
        rest.unit ?? current.unit,
        rest.alternativeUnit === undefined ? current.alternativeUnit : rest.alternativeUnit,
      );

      const enablesTracking =
        rest.tracking !== undefined && rest.tracking.mode !== current.tracking.mode;
      if (enablesTracking && current.tracking.mode !== "none")
        throw conflict("An existing batch or serial tracking mode cannot change");

      if (enablesTracking || changesType || changesUnit) {
        if (await hasStockActivity(tx, ctx.businessId, itemId))
          throw conflict(
            enablesTracking
              ? "Tracking cannot be enabled after stock activity"
              : changesType
                ? "Item type cannot change after stock activity"
                : "Primary unit cannot change after stock activity",
          );
      }
      if (changesType || changesUnit) {
        // The posting path writes invoice lines even for services, which have no stock movements.
        if (await hasInvoiceActivity(tx, ctx.businessId, itemId))
          throw conflict(
            changesType
              ? "Item type cannot change after invoice activity"
              : "Primary unit cannot change after invoice activity",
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
      if (rest.tracking !== undefined) await checkTracking(tx, type, rest.tracking);

      const currentSaleBasis = current.priceIsInclusive === 1;
      const currentPurchaseBasis = current.purchasePriceIncludesTax ?? currentSaleBasis;
      const saleBasis = salePriceIncludesTax ?? priceIsInclusive ?? currentSaleBasis;
      const purchaseBasis = purchasePriceIncludesTax ??
        (priceIsInclusive !== undefined && currentSaleBasis === currentPurchaseBasis
          ? priceIsInclusive
          : currentPurchaseBasis);
      const [row] = await tx
        .update(items)
        .set({
          ...rest,
          priceIsInclusive: saleBasis ? 1 : 0,
          purchasePriceIncludesTax: purchaseBasis,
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

export function restoreItem(ctx: RequestContext, itemId: string, input: RestoreItemRequest) {
  const { mutationId, ...values } = restoreItemSchema.parse(input);
  const request = {
    ...values,
    mutationId: itemMutationId(ctx, "item.restore.v1", itemId, values, mutationId),
  };
  return writeTenantResource(ctx, "item.restore.v1", itemId, request, itemResponseSchema, async (tx) => {
    const [current] = await tx.select().from(items).where(eq(items.id, itemId));
    if (!current) throw notFound("Item not found");
    if (!current.deletedAt) throw conflict("Item is already active");
    if (current.version !== values.baseVersion)
      throw conflict("Item changed on the server; reload before restoring");

    await requireActiveItemCategory(tx, current.categoryId);
    await checkSku(tx, current.sku, itemId);

    const [row] = await tx
      .update(items)
      .set({ deletedAt: null, updatedAt: new Date(), version: sql`${items.version} + 1` })
      .where(
        and(eq(items.id, itemId), eq(items.version, values.baseVersion), isNotNull(items.deletedAt)),
      )
      .returning();
    if (!row) throw conflict("Item changed while restoring");
    return itemResult(row, "update");
  });
}
