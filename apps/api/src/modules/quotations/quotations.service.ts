import {
  quotationListResponseSchema,
  quotationSchema,
  type cancelQuotationSchema,
  type convertQuotationSchema,
  type createQuotationSchema,
  type QuotationDocumentDraft,
  type quotationListQuerySchema,
  type updateQuotationSchema,
} from "@pos/contracts";
import {
  quotationChangeProblem,
  quotationFinancialYear,
  quotationInvoiceProblem,
  quotationNumberProblem,
  type QuotationRuleProblem,
} from "@pos/api-client";
import { formatDeviceQuotationNumber } from "@pos/domain";
import { and, asc, desc, eq, inArray, isNull, max } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { users } from "../../db/schema/auth.ts";
import { devices } from "../../db/schema/businesses.ts";
import { items } from "../../db/schema/items.ts";
import { parties } from "../../db/schema/parties.ts";
import { quotations, quotationVersions } from "../../db/schema/quotations.ts";
import { postedTransactions, transactionCancellations } from "../../db/schema/transactions.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { badRequest, conflict, notFound } from "../../http/errors.ts";

type Row = typeof quotations.$inferSelect;
type Action = "created" | "updated" | "cancelled" | "converted";

function raise(problem: QuotationRuleProblem | null) {
  if (problem) throw problem.kind === "conflict" ? conflict(problem.message) : badRequest(problem.message);
}

function read<T>(ctx: RequestContext, work: (tx: Tx) => Promise<T>) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx);
    return work(tx);
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

const summary = (row: Row) => ({
  id: row.id, number: row.number, deviceId: row.deviceId, status: row.status, version: row.version,
  partyId: row.partyId, date: row.date, expiresOn: row.expiresOn, invoiceId: row.invoiceId, draft: row.draft,
  createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
});

/** Quotations with their full history. Actor names are read live, like other history screens. */
async function withVersions(tx: Tx, ctx: RequestContext, rows: Row[]) {
  if (!rows.length) return [];
  const versions = await tx
    .select({ row: quotationVersions, name: users.name, phone: users.phone })
    .from(quotationVersions)
    .innerJoin(users, eq(users.id, quotationVersions.actorId))
    .where(and(eq(quotationVersions.businessId, ctx.businessId), inArray(quotationVersions.quotationId, rows.map((row) => row.id))))
    .orderBy(asc(quotationVersions.version));
  return rows.map((row) => quotationSchema.parse({
    ...summary(row),
    versions: versions.filter((entry) => entry.row.quotationId === row.id).map(({ row: version, name, phone }) => ({
      version: version.version, action: version.action, actorId: version.actorId, actorName: name || phone,
      at: version.createdAt.toISOString(), draft: version.draft,
    })),
  }));
}

async function findQuotation(tx: Tx, ctx: RequestContext, id: string) {
  const [row] = await tx.select().from(quotations).where(and(eq(quotations.businessId, ctx.businessId), eq(quotations.id, id)));
  if (!row) throw notFound("Quotation not found");
  return row;
}

/** Party and items must still be saved, active business records. */
async function checkReferences(tx: Tx, ctx: RequestContext, draft: QuotationDocumentDraft) {
  const [party] = await tx.select({ id: parties.id }).from(parties)
    .where(and(eq(parties.businessId, ctx.businessId), eq(parties.id, draft.party.id), isNull(parties.deletedAt)));
  if (!party) throw conflict("Choose an active party. This party was removed or archived.");
  const ids = [...new Set(draft.lines.map((line) => line.itemId))];
  const found = await tx.select({ id: items.id }).from(items)
    .where(and(eq(items.businessId, ctx.businessId), inArray(items.id, ids), isNull(items.deletedAt)));
  if (found.length !== ids.length) throw conflict("One or more items were deleted. Choose saved items.");
}

async function appendVersion(tx: Tx, ctx: RequestContext, row: Row, action: Action) {
  await tx.insert(quotationVersions).values({
    businessId: ctx.businessId, quotationId: row.id, version: row.version, action, draft: row.draft, actorId: ctx.userId,
  });
  const [detail] = await withVersions(tx, ctx, [row]);
  // Invalidation only: content reaches devices through the download, like Staff.
  return { response: detail!, events: [{ entity: "quotation", entityId: row.id, op: action === "created" ? "create" as const : "update" as const, version: row.version, payload: { id: row.id, version: row.version } }] };
}

export function listQuotations(ctx: RequestContext, query: z.output<typeof quotationListQuerySchema>) {
  return read(ctx, async (tx) => {
    const rows = await tx.select().from(quotations)
      .where(and(eq(quotations.businessId, ctx.businessId), query.status ? eq(quotations.status, query.status) : undefined))
      .orderBy(desc(quotations.date), desc(quotations.number))
      .limit(query.limit + 1).offset(query.offset);
    return quotationListResponseSchema.parse({
      quotations: rows.slice(0, query.limit).map(summary),
      nextOffset: rows.length > query.limit ? query.offset + query.limit : null,
    });
  });
}

export function getQuotation(ctx: RequestContext, id: string) {
  return read(ctx, async (tx) => (await withVersions(tx, ctx, [await findQuotation(tx, ctx, id)]))[0]!);
}

/** Every quotation with its history, for a quotation-v1 workspace download. */
export async function readQuotationDownload(tx: Tx, ctx: RequestContext) {
  return withVersions(tx, ctx, await tx.select().from(quotations).where(eq(quotations.businessId, ctx.businessId)));
}

/**
 * Web omits number: the next serial of this device's series is issued here, while the
 * client is online, and is final. A registered device uploading offline work sends the
 * number it already issued; it is accepted only in that device's own series.
 */
export function createQuotation(ctx: RequestContext, request: z.output<typeof createQuotationSchema>) {
  return writeTenantResource(ctx, "quotation.create.v1", request.id, request, quotationSchema, async (tx) => {
    const [device] = ctx.deviceId
      ? await tx.select().from(devices).where(and(eq(devices.businessId, ctx.businessId), eq(devices.id, ctx.deviceId)))
      : [];
    if (!device) throw badRequest("Sign in with a registered device before saving quotations");
    const finYear = quotationFinancialYear(request.draft.date);
    let serial: number;
    if (request.number) {
      raise(quotationNumberProblem(request.number, device.counterCode, request.draft.date));
      serial = Number(request.number.slice(request.number.lastIndexOf("/") + 1));
    } else {
      const [last] = await tx.select({ serial: max(quotations.serial) }).from(quotations)
        .where(and(eq(quotations.businessId, ctx.businessId), eq(quotations.deviceId, device.id), eq(quotations.finYear, finYear)));
      serial = (last?.serial ?? 0) + 1;
    }
    await checkReferences(tx, ctx, request.draft);
    const now = new Date();
    const [row] = await tx.insert(quotations).values({
      id: request.id, businessId: ctx.businessId, number: formatDeviceQuotationNumber(device.counterCode, finYear, serial),
      deviceId: device.id, finYear, serial, status: "open", version: 1, partyId: request.draft.party.id,
      date: request.draft.date, expiresOn: request.draft.expiresOn || null, invoiceId: null, draft: request.draft,
      createdAt: now, updatedAt: now, updatedByUserId: ctx.userId,
    }).onConflictDoNothing().returning();
    if (!row) throw conflict("This quotation ID or number is already in use");
    return appendVersion(tx, ctx, row, "created");
  });
}

export function updateQuotation(ctx: RequestContext, id: string, request: z.output<typeof updateQuotationSchema>) {
  return writeTenantResource(ctx, "quotation.update.v1", id, request, quotationSchema, async (tx) => {
    const current = await findQuotation(tx, ctx, id);
    raise(quotationChangeProblem(current, request.baseVersion, "update", request.draft.date));
    await checkReferences(tx, ctx, request.draft);
    const [row] = await tx.update(quotations).set({
      draft: request.draft, partyId: request.draft.party.id, date: request.draft.date, expiresOn: request.draft.expiresOn || null,
      version: current.version + 1, updatedAt: new Date(), updatedByUserId: ctx.userId,
    }).where(and(eq(quotations.businessId, ctx.businessId), eq(quotations.id, id))).returning();
    return appendVersion(tx, ctx, row!, "updated");
  });
}

export function cancelQuotation(ctx: RequestContext, id: string, request: z.output<typeof cancelQuotationSchema>) {
  return writeTenantResource(ctx, "quotation.cancel.v1", id, request, quotationSchema, async (tx) => {
    const current = await findQuotation(tx, ctx, id);
    raise(quotationChangeProblem(current, request.baseVersion, "cancel"));
    const [row] = await tx.update(quotations).set({ status: "cancelled", version: current.version + 1, updatedAt: new Date(), updatedByUserId: ctx.userId })
      .where(and(eq(quotations.businessId, ctx.businessId), eq(quotations.id, id))).returning();
    return appendVersion(tx, ctx, row!, "cancelled");
  });
}

/** Links an already-saved Sales Invoice; the invoice itself is posted by the normal invoice workflow. */
export function convertQuotation(ctx: RequestContext, id: string, request: z.output<typeof convertQuotationSchema>) {
  return writeTenantResource(ctx, "quotation.convert.v1", id, request, quotationSchema, async (tx) => {
    const current = await findQuotation(tx, ctx, id);
    raise(quotationChangeProblem(current, request.baseVersion, "convert"));
    const [invoice] = await tx.select({ kind: postedTransactions.kind, partyId: postedTransactions.partyId, cancellation: transactionCancellations.id, linked: quotations.id })
      .from(postedTransactions)
      .leftJoin(transactionCancellations, and(eq(transactionCancellations.businessId, postedTransactions.businessId), eq(transactionCancellations.transactionId, postedTransactions.id)))
      .leftJoin(quotations, and(eq(quotations.businessId, postedTransactions.businessId), eq(quotations.invoiceId, postedTransactions.id)))
      .where(and(eq(postedTransactions.businessId, ctx.businessId), eq(postedTransactions.id, request.invoiceId)));
    raise(quotationInvoiceProblem(invoice ? { kind: invoice.kind, partyId: invoice.partyId, cancelled: invoice.cancellation !== null, linkedQuotationId: invoice.linked } : null, current));
    const [row] = await tx.update(quotations).set({ status: "converted", invoiceId: request.invoiceId, version: current.version + 1, updatedAt: new Date(), updatedByUserId: ctx.userId })
      .where(and(eq(quotations.businessId, ctx.businessId), eq(quotations.id, id))).returning();
    return appendVersion(tx, ctx, row!, "converted");
  });
}
