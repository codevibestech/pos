import {
  createTransactionSchema,
  onlineInvoicePreviewSchema,
  onlineInvoicePreviewResponseSchema,
  onlineInvoiceResponseSchema,
  onlineInvoiceSubmitSchema,
  onlineOrderCancelSchema,
  onlineOrderDetailResponseSchema,
  merchantOnlineOrdersQuerySchema,
  merchantOnlineOrdersResponseSchema,
  type OnlineInvoicePreviewInput,
  type OnlineInvoiceSubmitInput,
  type OnlineOrderCancelInput,
  type MerchantOnlineOrdersQuery,
  type PreviewInvoiceResponse,
} from "@pos/contracts";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { writeTenantResource } from "../../db/resource-mutations.ts";
import { onlineOrders } from "../../db/schema/online-orders.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { AppError, badRequest, conflict, notFound } from "../../http/errors.ts";
import { previewInvoiceInTransaction } from "../transactions/invoice-draft.service.ts";
import { postInvoiceInTransaction } from "../transactions/transactions.service.ts";
import { summarizeOnlineOrder } from "./checkout.service.ts";
import { issueStoreToken, readStoreToken } from "./storefront-tokens.ts";

type Row = typeof onlineOrders.$inferSelect;
type PreviewRequest = ReturnType<typeof onlineInvoicePreviewSchema.parse>;

function merchantSummary(row: Row) {
  return {
    ...summarizeOnlineOrder(row),
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    invoiceId: row.invoiceId,
  };
}

function merchantDetail(row: Row) {
  return {
    ...merchantSummary(row),
    quote: row.quote,
    cancellationReason: row.cancellationReason,
    upiBankAccountId: row.upiPayee?.bankAccountId ?? null,
  };
}

function event(row: Row) {
  return {
    entity: "online-order",
    entityId: row.id,
    op: "update" as const,
    version: row.version,
    payload: { status: row.status, invoiceId: row.invoiceId },
  };
}

async function requireOrderReader(tx: Tx, ctx: RequestContext) {
  await lockManagedBusiness(tx, ctx.businessId, false);
  const member = await requireCurrentMember(tx, ctx);
  if (member.role !== "owner" && member.role !== "manager")
    throw new AppError(
      403,
      "forbidden",
      "Online order customer details require an owner or manager",
    );
}

async function readOrder(tx: Tx, ctx: RequestContext, id: string) {
  const [row] = await tx
    .select()
    .from(onlineOrders)
    .where(and(eq(onlineOrders.businessId, ctx.businessId), eq(onlineOrders.id, id)));
  if (!row) throw notFound("Order not found");
  return row;
}

function requireOpen(order: Row, version: number) {
  if (order.status !== "open") throw conflict("Only an open order can be changed");
  if (order.version !== version) throw conflict("Order version changed. Reload the order");
}

export function listMerchantOrders(ctx: RequestContext, input: MerchantOnlineOrdersQuery) {
  const query = merchantOnlineOrdersQuerySchema.parse(input);
  return withTenant(ctx.businessId, async (tx) => {
    await requireOrderReader(tx, ctx);
    const rows = await tx
      .select()
      .from(onlineOrders)
      .where(
        and(
          eq(onlineOrders.businessId, ctx.businessId),
          query.startDate ? gte(onlineOrders.orderDate, query.startDate) : undefined,
          query.endDate ? lte(onlineOrders.orderDate, query.endDate) : undefined,
          query.status ? eq(onlineOrders.status, query.status) : undefined,
          query.q === undefined
            ? undefined
            : sql`
        (strpos(lower(${onlineOrders.quotationNumber}), lower(${query.q})) > 0
          or strpos(lower(${onlineOrders.customerName}), lower(${query.q})) > 0
          or strpos(${onlineOrders.customerPhone}, ${query.q}) > 0)`,
        ),
      )
      .orderBy(desc(onlineOrders.orderDate), desc(onlineOrders.sequence))
      .offset(query.offset)
      .limit(query.limit + 1);
    const next = query.offset + query.limit;
    return merchantOnlineOrdersResponseSchema.parse({
      orders: rows.slice(0, query.limit).map(merchantSummary),
      nextOffset: rows.length > query.limit && next <= 10000 ? next : null,
    });
  });
}

export function getMerchantOrder(ctx: RequestContext, id: string) {
  return withTenant(ctx.businessId, async (tx) => {
    await requireOrderReader(tx, ctx);
    return onlineOrderDetailResponseSchema.parse({
      order: merchantDetail(await readOrder(tx, ctx, id)),
    });
  });
}

export function cancelMerchantOrder(
  ctx: RequestContext,
  id: string,
  input: OnlineOrderCancelInput,
) {
  const request = onlineOrderCancelSchema.parse(input);
  return writeTenantResource(
    ctx,
    "online-order.cancel.v1",
    id,
    request,
    onlineOrderDetailResponseSchema,
    async (tx) => {
      const order = await readOrder(tx, ctx, id);
      requireOpen(order, request.baseVersion);
      const [updated] = await tx
        .update(onlineOrders)
        .set({ status: "cancelled", version: 2, cancellationReason: request.reason })
        .where(and(eq(onlineOrders.businessId, ctx.businessId), eq(onlineOrders.id, id)))
        .returning();
      if (!updated) throw conflict("Order changed during cancellation");
      return { response: { order: merchantDetail(updated) }, events: [event(updated)] };
    },
  );
}

function orderShipping(order: Row) {
  return { id: order.id, ...order.quote.shipping };
}

const indiaDay = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

async function buildPreview(tx: Tx, ctx: RequestContext, order: Row, request: PreviewRequest) {
  requireOpen(order, request.baseVersion);
  if (request.invoice.date < order.orderDate)
    throw badRequest("Invoice date cannot precede the online order");
  const { invoice } = request;
  const lines = invoice.lines.map((line) => {
    const original = order.quote.lines.find((candidate) => candidate.itemId === line.itemId);
    if (!original || (line.sellingUnit && line.sellingUnit !== original.unit)) return line;
    return {
      ...line,
      sellingUnit: original.unit,
      ratePaise: line.ratePaise ?? original.ratePaise,
      gstRateBp: line.gstRateBp ?? original.gstRateBp,
      cessRateBp: line.cessRateBp ?? original.cessRateBp,
      rateIsInclusive: line.rateIsInclusive ?? original.rateIsInclusive,
      discountPaise: line.discountPaise ?? 0,
    };
  });
  const additionalCharges =
    invoice.additionalCharges ?? (order.quote.deliveryCharge ? [order.quote.deliveryCharge] : []);
  const preview = await previewInvoiceInTransaction(
    tx,
    ctx,
    { ...invoice, lines, additionalCharges },
    orderShipping(order),
  );
  const today = indiaDay.format(new Date());
  const issues = preview.invoice.lines.flatMap((line) =>
    (line.batchSnapshots ?? [])
      .filter((batch) => batch.expiresOn !== null && batch.expiresOn < today)
      .map((batch) => ({ code: "expired_batch", message: `Batch ${batch.number} has expired` })),
  );
  return issues.length
    ? { ...preview, issues: [...preview.issues, ...issues], canPost: false }
    : preview;
}

function reviewedFingerprint(
  ctx: RequestContext,
  order: Row,
  request: PreviewRequest,
  preview: PreviewInvoiceResponse,
) {
  return mutationRequestHash({
    actor: ctx.userId,
    device: ctx.deviceId,
    order: order.id,
    request,
    invoice: preview.invoice,
    posting: preview.input,
  });
}

export function previewOrderInvoice(
  ctx: RequestContext,
  id: string,
  input: OnlineInvoicePreviewInput,
) {
  const request = onlineInvoicePreviewSchema.parse(input);
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx, true);
    const order = await readOrder(tx, ctx, id);
    const preview = await buildPreview(tx, ctx, order, request);
    const review = preview.canPost
      ? await issueStoreToken(
          "invoice-review",
          reviewedFingerprint(ctx, order, request, preview),
          ctx.businessId,
          900,
        )
      : null;
    return onlineInvoicePreviewResponseSchema.parse({
      order: merchantDetail(order),
      preview,
      reviewToken: review?.accessToken ?? null,
    });
  });
}

export function postOrderInvoice(ctx: RequestContext, id: string, input: OnlineInvoiceSubmitInput) {
  const request = onlineInvoiceSubmitSchema.parse(input);
  return writeTenantResource(
    ctx,
    "online-order.invoice.v1",
    id,
    request,
    onlineInvoiceResponseSchema,
    async (tx) => {
      const order = await readOrder(tx, ctx, id);
      const { number, reviewToken, mutationId, ...draft } = request;
      const review = await readStoreToken(reviewToken, "invoice-review");
      if (review?.businessId !== ctx.businessId)
        throw new AppError(409, "invoice_review_required", "Preview and review the invoice again");
      const preview = await buildPreview(tx, ctx, order, draft);
      if (!preview.canPost || review.subject !== reviewedFingerprint(ctx, order, draft, preview))
        throw new AppError(
          409,
          "invoice_review_required",
          "Invoice data or availability changed. Preview and review it again",
        );
      const invoice = createTransactionSchema.parse({ ...preview.input, number, mutationId });
      const posted = await postInvoiceInTransaction(tx, ctx, invoice, orderShipping(order));
      const [updated] = await tx
        .update(onlineOrders)
        .set({ status: "invoiced", version: 2, invoiceId: invoice.id })
        .where(and(eq(onlineOrders.businessId, ctx.businessId), eq(onlineOrders.id, id)))
        .returning();
      if (!updated) throw conflict("Order changed during invoicing");
      return {
        response: { order: merchantDetail(updated), invoice: posted.response },
        events: [...posted.events, event(updated)],
      };
    },
  );
}
