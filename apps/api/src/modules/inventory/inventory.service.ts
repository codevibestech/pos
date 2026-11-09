import {
  adjustStockSchema, createGodownSchema, godownResponseSchema, MAIN_GODOWN, openingStockSchema,
  patchGodownSchema, stockWriteResponseSchema, transferStockSchema,
  type AdjustStockRequest, type CreateGodownRequest, type Godown, type OpeningStockRequest,
  type PatchGodownRequest, type StockBalanceQuery, type ParsedStockHistoryQuery, type TransferStockRequest,
} from "@pos/contracts";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { items } from "../../db/schema/items.ts";
import { selectInventoryItems } from "../../db/queries/inventory.ts";
import { stockMovements } from "../../db/schema/ledger.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";

const main: Godown = { id: MAIN_GODOWN, name: "Main Godown", address: null, version: 1, archived: false };
const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
});
const movementDate = sql<string>`coalesce(${stockMovements.effectiveDate}, (${stockMovements.createdAt} at time zone 'Asia/Kolkata')::date)::text`;
const sum = sql<string>`sum(${stockMovements.qtyMilli})::text`;

function checkDate(date: string) {
  if (date > calendar.format(new Date())) throw badRequest("Stock movements cannot be posted in the future");
}

function locationFilter(id?: string) {
  if (id === undefined) return undefined;
  return id === MAIN_GODOWN ? isNull(stockMovements.godownId) : eq(stockMovements.godownId, id);
}

function serializeGodown(row: typeof godowns.$inferSelect): Godown {
  return { id: row.id, name: row.name, address: row.address, version: row.version, archived: row.archivedAt !== null };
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
  const rows = await tx.select({ id: items.id }).from(items)
    .where(and(inArray(items.id, ids), active ? isNull(items.deletedAt) : undefined));
  if (rows.length !== ids.length) throw notFound("Item not found");
}

function readInventory<T>(ctx: RequestContext, read: (tx: Tx) => Promise<T>) {
  return withTenant(ctx.businessId, async tx => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    return read(tx);
  });
}

export function listGodowns(ctx: RequestContext) {
  return readInventory(ctx, async tx => ({
    godowns: [main, ...(await tx.select().from(godowns)
      .orderBy(asc(godowns.name), asc(godowns.id))).map(serializeGodown)],
  }));
}

function godownResult(row: typeof godowns.$inferSelect, op: "create" | "update") {
  const godown = serializeGodown(row);
  return { response: { godown }, events: [{ entity: "godown", entityId: row.id, op, version: row.version, payload: godown }] };
}

async function checkGodownName(tx: Tx, name: string, id?: string) {
  if (name.toLowerCase() === main.name.toLowerCase()) throw conflict("Main Godown is reserved");
  const [existing] = await tx.select({ id: godowns.id }).from(godowns)
    .where(and(isNull(godowns.archivedAt), sql`lower(${godowns.name}) = lower(${name})`));
  if (existing && existing.id !== id) throw conflict("An active godown already has this name");
}

export function createGodown(ctx: RequestContext, input: CreateGodownRequest) {
  const request = createGodownSchema.parse(input);
  return writeTenantResource(ctx, "godown.create.v1", ctx.businessId, request, godownResponseSchema, async tx => {
    await checkGodownName(tx, request.name);
    const [row] = await tx.insert(godowns).values({
      id: uuidv7(), businessId: ctx.businessId, name: request.name, address: request.address,
    }).returning();
    return godownResult(row!, "create");
  });
}

export function patchGodown(ctx: RequestContext, id: string, input: PatchGodownRequest) {
  const request = patchGodownSchema.parse(input);
  return writeTenantResource(ctx, "godown.patch.v1", id, request, godownResponseSchema, async tx => {
    const row = await getGodown(tx, id);
    if (request.baseVersion !== row.version) throw conflict("Godown version has changed");
    const archived = request.archived ?? (row.archivedAt !== null);
    const name = request.name ?? row.name;
    if (name.toLowerCase() === main.name.toLowerCase()) throw conflict("Main Godown is reserved");
    if (!archived) await checkGodownName(tx, name, id);
    if (archived && !row.archivedAt) {
      const [nonzero] = await tx.select({ itemId: stockMovements.itemId }).from(stockMovements)
        .where(eq(stockMovements.godownId, id)).groupBy(stockMovements.itemId)
        .having(sql`sum(${stockMovements.qtyMilli}) <> 0`).limit(1);
      if (nonzero) throw conflict("Reconcile all stock before archiving this godown");
    }
    const [updated] = await tx.update(godowns).set({
      name, address: request.address === undefined ? row.address : request.address,
      archivedAt: archived ? row.archivedAt ?? new Date() : null,
      version: row.version + 1, updatedAt: new Date(),
    }).where(eq(godowns.id, id)).returning();
    return godownResult(updated!, "update");
  });
}

export function listItems(ctx: RequestContext) {
  return withTenant(ctx.businessId, async tx => {
    const rows = await selectInventoryItems(tx);
    const items = rows.map(({ item, quantity }) => {
      const stockQtyMilli = safeQuantity(BigInt(quantity));
      return {
        ...item,
        stockQtyMilli,
        lowStock: item.lowStockAtMilli !== null && stockQtyMilli <= item.lowStockAtMilli,
      };
    });
    return { items, lowStockCount: items.filter(item => item.lowStock).length };
  });
}

function safeQuantity(value: bigint) {
  const qty = Number(value);
  if (!Number.isSafeInteger(qty)) throw conflict("Stock quantity exceeds supported range");
  return qty;
}

export function balances(ctx: RequestContext, query: StockBalanceQuery) {
  return readInventory(ctx, async tx => {
    await checkItems(tx, [query.itemId], false);
    if (query.godownId !== undefined) await checkLocation(tx, query.godownId);
    const rows = await tx.select({ godownId: stockMovements.godownId, quantity: sum }).from(stockMovements)
      .where(and(eq(stockMovements.itemId, query.itemId), locationFilter(query.godownId)))
      .groupBy(stockMovements.godownId).orderBy(sql`${stockMovements.godownId} nulls first`);
    return {
      itemId: query.itemId,
      totalQtyMilli: safeQuantity(rows.reduce((total, row) => total + BigInt(row.quantity), 0n)),
      balances: rows.length ? rows.map(row => ({
        godownId: row.godownId ?? MAIN_GODOWN, qtyMilli: safeQuantity(BigInt(row.quantity)),
      })) : [{ godownId: query.godownId ?? MAIN_GODOWN, qtyMilli: 0 }],
    };
  });
}

function serializeMovement(row: typeof stockMovements.$inferSelect, date: string) {
  return {
    id: row.id, itemId: row.itemId, godownId: row.godownId ?? MAIN_GODOWN, qtyMilli: row.qtyMilli,
    reason: row.reason, refId: row.refId, note: row.note, date, createdAt: row.createdAt.toISOString(),
  };
}

export function history(ctx: RequestContext, query: ParsedStockHistoryQuery) {
  return readInventory(ctx, async tx => {
    await checkItems(tx, [query.itemId], false);
    if (query.godownId !== undefined) await checkLocation(tx, query.godownId);
    const rows = await tx.select({ row: stockMovements, date: movementDate }).from(stockMovements)
      .where(and(eq(stockMovements.itemId, query.itemId), locationFilter(query.godownId)))
      .orderBy(desc(movementDate), desc(stockMovements.createdAt), desc(stockMovements.id))
      .offset(query.offset).limit(query.limit + 1);
    return {
      movements: rows.slice(0, query.limit).map(({ row, date }) => serializeMovement(row, date)),
      nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
    };
  });
}

type MovementLine = { itemId: string; godownId: string; qtyMilli: number };

async function appendMovements(tx: Tx, ctx: RequestContext, request: { mutationId: string; date: string; note: string },
  reason: "opening" | "adjustment" | "transfer", lines: MovementLine[]) {
  const rows = await tx.insert(stockMovements).values(lines.map(line => ({
    itemId: line.itemId, qtyMilli: line.qtyMilli,
    godownId: line.godownId === MAIN_GODOWN ? null : line.godownId,
    id: uuidv7(), businessId: ctx.businessId, effectiveDate: request.date,
    note: request.note || null, refId: request.mutationId, reason,
  }))).returning();
  const movements = rows.map(row => serializeMovement(row, request.date));
  return {
    response: { movements },
    events: movements.map(movement => ({ entity: "stock-movement", entityId: movement.id, op: "create" as const, payload: movement })),
  };
}

export function recordStock(ctx: RequestContext, input: OpeningStockRequest | AdjustStockRequest, opening: boolean) {
  const request = (opening ? openingStockSchema : adjustStockSchema).parse(input);
  const reason = opening ? "opening" : "adjustment";
  return writeTenantResource(ctx, `inventory.${reason}.v1`, request.itemId, request, stockWriteResponseSchema, async tx => {
    checkDate(request.date);
    await checkItems(tx, [request.itemId]);
    await checkLocation(tx, request.godownId, true);
    if (opening) {
      const [existing] = await tx.select({ id: stockMovements.id }).from(stockMovements)
        .where(and(eq(stockMovements.itemId, request.itemId), locationFilter(request.godownId))).limit(1);
      if (existing) throw conflict("Opening stock requires a location with no movement history for this item");
    }
    return appendMovements(tx, ctx, request, reason, [request]);
  });
}

export function transfer(ctx: RequestContext, input: TransferStockRequest) {
  const request = transferStockSchema.parse(input);
  return writeTenantResource(ctx, "inventory.transfer.v1", ctx.businessId, request, stockWriteResponseSchema, async tx => {
    checkDate(request.date);
    await checkItems(tx, request.lines.map(line => line.itemId));
    await checkLocation(tx, request.fromGodownId, true);
    await checkLocation(tx, request.toGodownId, true);
    const movements = request.lines.flatMap(line => [
      { ...line, godownId: request.fromGodownId, qtyMilli: -line.qtyMilli },
      { ...line, godownId: request.toGodownId },
    ]);
    return appendMovements(tx, ctx, request, "transfer", movements);
  });
}
