import {
  adjustStockSchema,
  inventorySearchQuerySchema,
  inventorySearchResponseSchema,
  type InventorySearchQuery,
  createGodownSchema,
  godownResponseSchema,
  MAIN_GODOWN,
  itemBatchListQuerySchema,
  itemBatchMutationSchema,
  itemBatchMutationResponseSchema,
  itemTrackingSchema,
  type ItemBatchListQuery,
  type ItemBatchMutation,
  type ItemTracking,
  openingStockSchema,
  patchGodownSchema,
  stockWriteResponseSchema,
  transferStockSchema,
  type AdjustStockRequest,
  type CreateGodownRequest,
  type Godown,
  type OpeningStockRequest,
  type PatchGodownRequest,
  type StockBalanceQuery,
  type ParsedStockHistoryQuery,
  type TransferStockRequest,
} from "@pos/contracts";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { items } from "../../db/schema/items.ts";
import { itemPricing } from "../../db/schema/item-pricing.ts";
import { readInventorySearch } from "../../db/queries/inventory-search.ts";
import { batchConversionReason } from "../../db/queries/batch-conversion.ts";
import { selectInventoryItems } from "../../db/queries/inventory.ts";
import { stockMovements } from "../../db/schema/ledger.ts";
import type { SyncEntry } from "../../db/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { serializeItem } from "../items/items.service.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";

export const main: Godown = {
  id: MAIN_GODOWN,
  name: "Main Godown",
  address: null,
  version: 1,
  archived: false,
};
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const movementDate = sql<string>`coalesce(${stockMovements.effectiveDate}, (${stockMovements.createdAt} at time zone 'Asia/Kolkata')::date)::text`;
const sum = sql<string>`sum(${stockMovements.qtyMilli})::text`;

function checkDate(date: string) {
  if (date > calendar.format(new Date()))
    throw badRequest("Stock movements cannot be posted in the future");
}

function locationFilter(id?: string) {
  if (id === undefined) return undefined;
  return id === MAIN_GODOWN ? isNull(stockMovements.godownId) : eq(stockMovements.godownId, id);
}

export function serializeGodown(row: typeof godowns.$inferSelect): Godown {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    version: row.version,
    archived: row.archivedAt !== null,
  };
}

async function getGodown(tx: Tx, id: string, active = false) {
  const [row] = await tx.select().from(godowns).where(eq(godowns.id, id));
  if (!row) throw notFound("Godown not found");
  if (active && row.archivedAt) throw conflict("Godown is archived");
  return row;
}

async function checkLocation(tx: Tx, id: string, active = false) {
  if (id !== MAIN_GODOWN) await getGodown(tx, id, active);
}

async function checkItems(tx: Tx, ids: string[], active = true) {
  const rows = await tx
    .select({
      id: items.id,
      type: items.type,
      trackingMode: sql<string>`${items.tracking}->>'mode'`,
    })
    .from(items)
    .where(and(inArray(items.id, ids), active ? isNull(items.deletedAt) : undefined));
  if (rows.length !== ids.length) throw notFound("Item not found");
  if (active && rows.some((row) => row.type === "service"))
    throw badRequest("Services do not track stock");
  if (active && rows.some((row) => row.trackingMode !== "none"))
    throw conflict("Stock posting for batch or serial items is not available yet");
}

function readInventory<T>(ctx: RequestContext, read: (tx: Tx) => Promise<T>) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    return read(tx);
  });
}

export function listGodowns(ctx: RequestContext) {
  return readInventory(ctx, async (tx) => ({
    godowns: [
      main,
      ...(await tx.select().from(godowns).orderBy(asc(godowns.name), asc(godowns.id))).map(
        serializeGodown,
      ),
    ],
  }));
}

function godownResult(row: typeof godowns.$inferSelect, op: "create" | "update") {
  const godown = serializeGodown(row);
  return {
    response: { godown },
    events: [{ entity: "godown", entityId: row.id, op, version: row.version, payload: godown }],
  };
}

async function checkGodownName(tx: Tx, name: string, id?: string) {
  if (name.toLowerCase() === main.name.toLowerCase()) throw conflict("Main Godown is reserved");
  const [existing] = await tx
    .select({ id: godowns.id })
    .from(godowns)
    .where(and(isNull(godowns.archivedAt), sql`lower(${godowns.name}) = lower(${name})`));
  if (existing && existing.id !== id) throw conflict("An active godown already has this name");
}

export function createGodown(ctx: RequestContext, input: CreateGodownRequest) {
  const request = createGodownSchema.parse(input);
  return writeTenantResource(
    ctx,
    "godown.create.v1",
    ctx.businessId,
    request,
    godownResponseSchema,
    async (tx) => {
      await checkGodownName(tx, request.name);
      const [row] = await tx
        .insert(godowns)
        .values({
          id: request.id ?? uuidv7(),
          businessId: ctx.businessId,
          name: request.name,
          address: request.address,
        })
        .onConflictDoNothing({ target: godowns.id })
        .returning();
      if (!row) throw conflict('Godown ID is unavailable');
      return godownResult(row!, "create");
    },
  );
}

export function patchGodown(ctx: RequestContext, id: string, input: PatchGodownRequest) {
  const request = patchGodownSchema.parse(input);
  return writeTenantResource(
    ctx,
    "godown.patch.v1",
    id,
    request,
    godownResponseSchema,
    async (tx) => {
      const row = await getGodown(tx, id);
      if (request.baseVersion !== row.version) throw conflict("Godown version has changed");
      const archived = request.archived ?? row.archivedAt !== null;
      const name = request.name ?? row.name;
      if (name.toLowerCase() === main.name.toLowerCase()) throw conflict("Main Godown is reserved");
      if (!archived) await checkGodownName(tx, name, id);
      if (archived && !row.archivedAt) {
        const [nonzero] = await tx
          .select({ itemId: stockMovements.itemId })
          .from(stockMovements)
          .where(eq(stockMovements.godownId, id))
          .groupBy(stockMovements.itemId)
          .having(sql`sum(${stockMovements.qtyMilli}) <> 0`)
          .limit(1);
        if (nonzero) throw conflict("Reconcile all stock before archiving this godown");
      }
      const [updated] = await tx
        .update(godowns)
        .set({
          name,
          address: request.address === undefined ? row.address : request.address,
          archivedAt: archived ? (row.archivedAt ?? new Date()) : null,
          version: row.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(godowns.id, id))
        .returning();
      return godownResult(updated!, "update");
    },
  );
}

export function listItems(ctx: RequestContext) {
  return withTenant(ctx.businessId, async (tx) => {
    const rows = await selectInventoryItems(tx);
    const items = rows.map(({ item, quantity }) => {
      const stockQtyMilli = safeQuantity(BigInt(quantity));
      return {
        ...serializeItem(item),
        stockQtyMilli,
        lowStock: item.lowStockAtMilli !== null && stockQtyMilli <= item.lowStockAtMilli,
      };
    });
    return { items, lowStockCount: items.filter((item) => item.lowStock).length };
  });
}

export function searchItems(ctx: RequestContext, input: InventorySearchQuery) {
  const query = inventorySearchQuerySchema.parse(input);
  return withTenant(
    ctx.businessId,
    async (tx) => {
      await lockManagedBusiness(tx, ctx.businessId, false);
      await requireCurrentMember(tx, ctx);
      const { rows, totalCount, summary } = await readInventorySearch(tx, ctx.businessId, query);
      return inventorySearchResponseSchema.parse({
        items: rows.map(({ item, quantity }) => {
          const stockQtyMilli = safeQuantity(BigInt(quantity));
          return {
            ...serializeItem(item),
            stockQtyMilli,
            lowStock: item.lowStockAtMilli !== null && stockQtyMilli <= item.lowStockAtMilli,
          };
        }),
        page: query.page,
        perPage: query.perPage,
        totalCount,
        summary,
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

function safeQuantity(value: bigint) {
  const qty = Number(value);
  if (!Number.isSafeInteger(qty)) throw conflict("Stock quantity exceeds supported range");
  return qty;
}

export function balances(ctx: RequestContext, query: StockBalanceQuery) {
  return readInventory(ctx, async (tx) => {
    await checkItems(tx, [query.itemId], false);
    if (query.godownId !== undefined) await checkLocation(tx, query.godownId);
    const rows = await tx
      .select({ godownId: stockMovements.godownId, quantity: sum })
      .from(stockMovements)
      .where(and(eq(stockMovements.itemId, query.itemId), locationFilter(query.godownId)))
      .groupBy(stockMovements.godownId)
      .orderBy(sql`${stockMovements.godownId} nulls first`);
    return {
      itemId: query.itemId,
      totalQtyMilli: safeQuantity(rows.reduce((total, row) => total + BigInt(row.quantity), 0n)),
      balances: rows.length
        ? rows.map((row) => ({
            godownId: row.godownId ?? MAIN_GODOWN,
            qtyMilli: safeQuantity(BigInt(row.quantity)),
          }))
        : [{ godownId: query.godownId ?? MAIN_GODOWN, qtyMilli: 0 }],
    };
  });
}

export function serializeMovement(row: typeof stockMovements.$inferSelect, date: string) {
  return {
    id: row.id,
    itemId: row.itemId,
    godownId: row.godownId ?? MAIN_GODOWN,
    qtyMilli: row.qtyMilli,
    reason: row.reason,
    refId: row.refId,
    ...(row.batchId ? { batchId: row.batchId } : {}),
    ...(row.serialId ? { serialId: row.serialId } : {}),
    note: row.note,
    date,
    createdAt: row.createdAt.toISOString(),
  };
}

export function history(ctx: RequestContext, query: ParsedStockHistoryQuery) {
  return readInventory(ctx, async (tx) => {
    await checkItems(tx, [query.itemId], false);
    if (query.godownId !== undefined) await checkLocation(tx, query.godownId);
    const rows = await tx
      .select({ row: stockMovements, date: movementDate })
      .from(stockMovements)
      .where(and(eq(stockMovements.itemId, query.itemId), locationFilter(query.godownId)))
      .orderBy(desc(movementDate), desc(stockMovements.createdAt), desc(stockMovements.id))
      .offset(query.offset)
      .limit(query.limit + 1);
    return {
      movements: rows.slice(0, query.limit).map(({ row, date }) => serializeMovement(row, date)),
      nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
    };
  });
}

type MovementLine = { itemId: string; godownId: string; qtyMilli: number; batchId?: string };

async function appendMovements(
  tx: Tx,
  ctx: RequestContext,
  request: { mutationId: string; date: string; note: string },
  reason: "opening" | "adjustment" | "transfer" | "batch_write_off" | typeof batchConversionReason,
  lines: MovementLine[],
) {
  if (!lines.length) return { response: { movements: [] }, events: [] };
  const rows = await tx
    .insert(stockMovements)
    .values(
      lines.map((line) => ({
        itemId: line.itemId,
        batchId: line.batchId,
        qtyMilli: line.qtyMilli,
        godownId: line.godownId === MAIN_GODOWN ? null : line.godownId,
        id: uuidv7(),
        businessId: ctx.businessId,
        effectiveDate: request.date,
        note: request.note || null,
        refId: request.mutationId,
        reason,
      })),
    )
    .returning();
  const movements = rows.map((row) => serializeMovement(row, request.date));
  return {
    response: { movements },
    events: movements.map((movement) => ({
      entity: "stock-movement",
      entityId: movement.id,
      op: "create" as const,
      payload: movement,
    })),
  };
}

export function recordStock(
  ctx: RequestContext,
  input: OpeningStockRequest | AdjustStockRequest,
  opening: boolean,
) {
  const request = (opening ? openingStockSchema : adjustStockSchema).parse(input);
  const reason = opening ? "opening" : "adjustment";
  return writeTenantResource(
    ctx,
    `inventory.${reason}.v1`,
    request.itemId,
    request,
    stockWriteResponseSchema,
    async (tx) => {
      checkDate(request.date);
      await checkItems(tx, [request.itemId]);
      await checkLocation(tx, request.godownId, true);
      if (opening) {
        const [existing] = await tx
          .select({ id: stockMovements.id })
          .from(stockMovements)
          .where(and(eq(stockMovements.itemId, request.itemId), locationFilter(request.godownId)))
          .limit(1);
        if (existing)
          throw conflict(
            "Opening stock requires a location with no movement history for this item",
          );
      }
      return appendMovements(tx, ctx, request, reason, [request]);
    },
  );
}

export function transfer(ctx: RequestContext, input: TransferStockRequest) {
  const request = transferStockSchema.parse(input);
  return writeTenantResource(
    ctx,
    "inventory.transfer.v1",
    ctx.businessId,
    request,
    stockWriteResponseSchema,
    async (tx) => {
      checkDate(request.date);
      await checkItems(
        tx,
        request.lines.map((line) => line.itemId),
      );
      await checkLocation(tx, request.fromGodownId, true);
      await checkLocation(tx, request.toGodownId, true);
      const movements = request.lines.flatMap((line) => [
        { ...line, godownId: request.fromGodownId, qtyMilli: -line.qtyMilli },
        { ...line, godownId: request.toGodownId },
      ]);
      return appendMovements(tx, ctx, request, "transfer", movements);
    },
  );
}

type Batch = Extract<ItemTracking, { mode: "batch" }>["batches"][number];

async function getBatchedItem(tx: Tx, itemId: string) {
  const [item] = await tx
    .select()
    .from(items)
    .where(and(eq(items.id, itemId), isNull(items.deletedAt)));
  if (!item) throw notFound("Item not found");
  const tracking = itemTrackingSchema.parse(item.tracking);
  if (tracking.mode !== "batch") throw conflict("Item does not use batch tracking");
  return { item, tracking };
}

function batchStockRows(tx: Tx, itemId: string, batchIds: string[]) {
  return tx
    .select({
      batchId: stockMovements.batchId,
      godownId: stockMovements.godownId,
      quantity: sum,
      latestDate: sql<string>`max(${movementDate})`,
    })
    .from(stockMovements)
    .where(and(eq(stockMovements.itemId, itemId), inArray(stockMovements.batchId, batchIds)))
    .groupBy(stockMovements.batchId, stockMovements.godownId)
    .orderBy(sql`${stockMovements.godownId} nulls first`);
}

type BatchStockRow = Awaited<ReturnType<typeof batchStockRows>>[number];

function batchWithStock(batch: Batch, rows: BatchStockRow[]) {
  return {
    ...batch,
    totalQtyMilli: safeQuantity(rows.reduce((total, row) => total + BigInt(row.quantity), 0n)),
    balances: rows.map((row) => ({
      godownId: row.godownId ?? MAIN_GODOWN,
      qtyMilli: safeQuantity(BigInt(row.quantity)),
    })),
  };
}

export function listBatches(ctx: RequestContext, input: ItemBatchListQuery) {
  const query = itemBatchListQuerySchema.parse(input);
  return readInventory(ctx, async (tx) => {
    const { item, tracking } = await getBatchedItem(tx, query.itemId);
    const today = calendar.format(new Date());
    const search = query.search?.toLowerCase();
    const selected = tracking.batches.filter((batch) => {
      if (search && !batch.number.toLowerCase().includes(search)) return false;
      if (query.status === "all") return true;
      if (query.status === "archived") return batch.archivedAt !== null;
      if (batch.archivedAt) return false;
      const expired = batch.expiresOn !== null && batch.expiresOn < today;
      return query.status === "active" || (query.status === "expired" ? expired : !expired);
    });
    const rows = await batchStockRows(
      tx,
      item.id,
      selected.map((batch) => batch.id),
    );
    return {
      itemId: item.id,
      itemVersion: item.version,
      batches: selected.map((batch) =>
        batchWithStock(
          batch,
          rows.filter((row) => row.batchId === batch.id),
        ),
      ),
    };
  });
}

async function convertStockToBatch(
  tx: Tx,
  ctx: RequestContext,
  request: Extract<ReturnType<typeof itemBatchMutationSchema.parse>, { action: "convert" }>,
) {
  checkDate(request.date);
  const [item] = await tx.select().from(items).where(and(eq(items.id, request.itemId), isNull(items.deletedAt)));
  if (!item) throw notFound("Item not found");
  if (item.version !== request.baseVersion) throw conflict("Item version has changed");
  if (item.type !== "product" || item.tracking.mode !== "none")
    throw conflict("Only an untracked product can be converted to batches");
  const [pricing] = await tx.select({ values: itemPricing.values }).from(itemPricing)
    .where(and(eq(itemPricing.businessId, ctx.businessId), eq(itemPricing.itemId, item.id)));
  if (pricing?.values.wholesale || pricing?.values.partyPrices.length)
    throw conflict("Clear wholesale and party prices before converting stock to a batch");

  const stock = await tx
    .select({ godownId: stockMovements.godownId, quantity: sum, latestDate: sql<string>`max(${movementDate})` })
    .from(stockMovements)
    .where(and(eq(stockMovements.itemId, item.id), isNull(stockMovements.batchId), isNull(stockMovements.serialId)))
    .groupBy(stockMovements.godownId);
  if (stock.some((row) => row.latestDate > request.date))
    throw conflict("Conversion date cannot precede existing stock movements");
  if (stock.some((row) => BigInt(row.quantity) < 0n))
    throw conflict("Reconcile negative stock at each godown before conversion");
  const occupied = stock.filter((row) => BigInt(row.quantity) > 0n);
  if (!occupied.length) throw conflict("Conversion requires positive stock in at least one godown");

  const allocations = occupied.map((row) => ({
    godownId: row.godownId ?? MAIN_GODOWN,
    qtyMilli: safeQuantity(BigInt(row.quantity)),
  }));
  for (const allocation of allocations) await checkLocation(tx, allocation.godownId, true);
  const now = new Date();
  const tracking = itemTrackingSchema.safeParse({
    mode: "batch",
    batches: [{ ...request.batch, createdAt: now.toISOString(), archivedAt: null, openingDate: request.date, openingAllocations: allocations }],
  });
  if (!tracking.success || tracking.data.mode !== "batch")
    throw badRequest("Check the batch metadata and supported number of godowns");
  const batch = tracking.data.batches[0]!;
  const writes = await appendMovements(tx, ctx, request, batchConversionReason, allocations.flatMap(({ godownId, qtyMilli }) => [
    { itemId: item.id, godownId, qtyMilli: -qtyMilli },
    { itemId: item.id, godownId, qtyMilli, batchId: batch.id },
  ]));
  const [updated] = await tx.update(items)
    .set({ tracking: tracking.data, version: sql`${items.version} + 1`, updatedAt: now })
    .where(eq(items.id, item.id)).returning();
  return {
    response: { ...writes.response, itemVersion: updated!.version, batch: batchWithStock(batch, await batchStockRows(tx, item.id, [batch.id])) },
    events: [...writes.events, { entity: "item", entityId: item.id, op: "update" as const, version: updated!.version, payload: serializeItem(updated!) }],
  };
}

export function mutateBatch(ctx: RequestContext, input: ItemBatchMutation) {
  const request = itemBatchMutationSchema.parse(input);
  return writeTenantResource(
    ctx,
    `inventory.batch.${request.action}.v1`,
    request.itemId,
    request,
    itemBatchMutationResponseSchema,
    async (tx) => {
      if (request.action === "convert") return convertStockToBatch(tx, ctx, request);
      const { item, tracking } = await getBatchedItem(tx, request.itemId);
      if ("baseVersion" in request && item.version !== request.baseVersion)
        throw conflict("Item version has changed");

      const batchId = request.action === "save" ? request.batch.id : request.batchId;
      const previous = tracking.batches.find((batch) => batch.id === batchId);
      if (previous?.archivedAt) throw conflict("Batch is archived");
      if (!previous && request.action !== "save") throw notFound("Batch not found");

      const stock = await batchStockRows(tx, item.id, [batchId]);
      const balances = new Map(
        stock.map((row) => [row.godownId ?? MAIN_GODOWN, BigInt(row.quantity)]),
      );
      const movement = (godownId: string, qtyMilli: number) => ({
        itemId: item.id,
        batchId,
        godownId,
        qtyMilli,
      });
      let batch = previous;
      let writes: Awaited<ReturnType<typeof appendMovements>>;
      const now = new Date();

      if (request.action === "save") {
        batch = {
          ...request.batch,
          createdAt: previous?.createdAt ?? now.toISOString(),
          archivedAt: null,
        };
        const updated = {
          mode: "batch" as const,
          batches: [...tracking.batches.filter((row) => row.id !== batchId), batch],
        };
        if (!itemTrackingSchema.safeParse(updated).success)
          throw badRequest("Check batch number uniqueness, date order, godowns and batch limit");

        if (stock.length && previous) {
          const key = (row: Batch) =>
            JSON.stringify(
              row.openingAllocations.map(({ godownId, qtyMilli }) => [godownId, qtyMilli]).sort(),
            );
          if (batch.openingDate !== previous.openingDate || key(batch) !== key(previous))
            throw conflict("Posted opening stock cannot change");
        }
        if (batch.openingDate) checkDate(batch.openingDate);
        const opening = stock.length ? [] : batch.openingAllocations;
        for (const allocation of opening) await checkLocation(tx, allocation.godownId, true);
        writes = await appendMovements(
          tx,
          ctx,
          {
            mutationId: request.mutationId,
            date: batch.openingDate ?? calendar.format(now),
            note: "",
          },
          "opening",
          opening.map((row) => movement(row.godownId, row.qtyMilli)),
        );
      } else {
        checkDate(request.date);
        if (stock.some((row) => row.latestDate > request.date))
          throw conflict("Date cannot precede the latest movement for this batch");
        if (request.action === "transfer") {
          await checkLocation(tx, request.fromGodownId, true);
          await checkLocation(tx, request.toGodownId, true);
          if ((balances.get(request.fromGodownId) ?? 0n) < BigInt(request.qtyMilli))
            throw conflict("Insufficient batch stock in the source godown");
          writes = await appendMovements(tx, ctx, request, "transfer", [
            movement(request.fromGodownId, -request.qtyMilli),
            movement(request.toGodownId, request.qtyMilli),
          ]);
        } else {
          const [voucherMovement] = await tx
            .select({ id: stockMovements.id })
            .from(stockMovements)
            .where(
              and(
                eq(stockMovements.itemId, item.id),
                eq(stockMovements.batchId, batchId),
                inArray(stockMovements.reason, ["sale", "purchase", batchConversionReason]),
              ),
            )
            .limit(1);
          if (voucherMovement)
            throw conflict("Batches with invoice or conversion history cannot be archived");
          const remaining = [...balances].filter(([, qty]) => qty !== 0n);
          if (remaining.length && !request.writeOffStock)
            throw conflict("Reconcile batch stock or confirm a stock write-off");
          writes = await appendMovements(
            tx,
            ctx,
            request,
            "batch_write_off",
            remaining.map(([godownId, qty]) => movement(godownId, safeQuantity(-qty))),
          );
          batch = { ...previous!, archivedAt: now.toISOString() };
        }
      }

      let itemVersion = item.version;
      const events: Omit<SyncEntry, "businessId" | "deviceId">[] = [...writes.events];
      if (request.action !== "transfer") {
        const batches = previous
          ? tracking.batches.map((row) => (row.id === batchId ? batch! : row))
          : [...tracking.batches, batch!];
        const [updated] = await tx
          .update(items)
          .set({
            tracking: { mode: "batch", batches },
            version: sql`${items.version} + 1`,
            updatedAt: now,
          })
          .where(eq(items.id, item.id))
          .returning();
        itemVersion = updated!.version;
        events.push({
          entity: "item",
          entityId: item.id,
          op: "update",
          version: itemVersion,
          payload: serializeItem(updated!),
        });
      }
      return {
        response: {
          ...writes.response,
          itemVersion,
          batch: batchWithStock(batch!, await batchStockRows(tx, item.id, [batchId])),
        },
        events,
      };
    },
  );
}
