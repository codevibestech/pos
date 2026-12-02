import {
  MAIN_GODOWN,
  reviseInvoiceSchema,
  invoiceHistoryQuerySchema,
  invoiceHistoryResponseSchema,
  type ReviseInvoiceInput,
  type InvoiceHistoryQuery,
  allocatePaymentSchema,
  cancelTransactionSchema,
  createTransactionPaymentSchema,
  createTransactionReturnSchema,
  createTransactionSchema,
  partyBalanceQuerySchema,
  partyBalanceResponseSchema,
  paymentAllocationResponseSchema,
  partyLedgerQuerySchema,
  partyLedgerResponseSchema,
  type PartyLedgerQuery,
  postedTransactionSchema,
  transactionResponseSchema,
  transactionsQuerySchema,
  transactionsResponseSchema,
  type AllocatePaymentInput,
  type CancelTransactionInput,
  type CreateTransactionInput,
  type CreateTransactionPaymentInput,
  type CreateTransactionReturnInput,
  type PartyBalanceQuery,
  type PartyShippingAddress,
  type PostedTransaction,
  type PostedTransactionLine,
  type TransactionsQuery,
} from "@pos/contracts";
import {
  exceedsCreditLimit,
  calcInvoiceWithPricing,
  prorateInvoiceLine,
  summarizeInvoicePricing,
  primaryStockQuantity,
  QTY_SCALE,
  financialYearTag,
  formatInvoiceNumber,
  mulDiv,
  sumPaise,
  transactionBalanceEffect,
  transactionDirections,
} from "@pos/domain";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import {
  currentTransaction,
  latestRevisionDate,
  revisionHistoryRows,
} from "../../db/queries/invoice-revisions.ts";
import { invoiceRevisions } from "../../db/schema/invoice-revisions.ts";
import { uuidv7 } from "uuidv7";
import type { Tx } from "../../db/client.ts";
import { readBatchConversion } from "../../db/queries/batch-conversion.ts";
import { lockManagedBusiness, requireCurrentMember } from "../../db/queries/manage-users.ts";
import { latestSettlementDate } from "../../db/queries/financial-reports.ts";
import { readTransactionList } from "../../db/queries/transaction-list.ts";
import { readPartyBalance, readPartyLedger } from "../../db/queries/party-balance.ts";
import { bankAccounts } from "../../db/schema/bank-accounts.ts";
import { businesses, devices } from "../../db/schema/businesses.ts";
import { invoices, invoiceLines } from "../../db/schema/invoices.ts";
import { godowns } from "../../db/schema/godowns.ts";
import { items } from "../../db/schema/items.ts";
import { ledgerEntries, stockMovements } from "../../db/schema/ledger.ts";
import { parties } from "../../db/schema/parties.ts";
import {
  paymentAllocations,
  postedTransactions,
  transactionCancellations,
} from "../../db/schema/transactions.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { AppError, badRequest, conflict, notFound } from "../../http/errors.ts";
import { postSerialStock } from "../inventory/serial-stock.ts";
import { writePartyResource } from "../parties/parties.mutations.ts";

const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const today = () => calendar.format(new Date());
const zeroTotals = {
  taxablePaise: 0,
  cgstPaise: 0,
  sgstPaise: 0,
  igstPaise: 0,
  cessPaise: 0,
  subTotalPaise: 0,
  roundOffPaise: 0,
  totalPaise: 0,
};
const invoiceKind = (kind: string) => kind === "sale" || kind === "purchase";
const paymentKind = (kind: string) => kind === "payment-in" || kind === "payment-out";
const event = (entityId: string, payload: unknown, entity = "transaction") => ({
  entity,
  entityId,
  op: "create" as const,
  version: 1,
  payload,
});

function checkDate(date: string) {
  if (date > today()) throw badRequest("Transactions cannot be posted in the future");
}
async function party(tx: Tx, ctx: RequestContext, id: string, active = true) {
  const [row] = await tx
    .select()
    .from(parties)
    .where(and(eq(parties.businessId, ctx.businessId), eq(parties.id, id)));
  if (!row) throw notFound("Party not found");
  if (active && row.deletedAt) throw conflict("Restore the party before posting transactions");
  return row;
}
async function document(tx: Tx, ctx: RequestContext, id: string) {
  const row = await currentTransaction(tx, ctx.businessId, id);
  if (!row) throw notFound("Transaction not found");
  return postedTransactionSchema.parse(row);
}
async function cancellation(tx: Tx, ctx: RequestContext, id: string) {
  const [row] = await tx
    .select()
    .from(transactionCancellations)
    .where(
      and(
        eq(transactionCancellations.businessId, ctx.businessId),
        eq(transactionCancellations.transactionId, id),
      ),
    );
  return row ?? null;
}
async function activeReturns(tx: Tx, ctx: RequestContext, id: string) {
  const rows = await tx
    .select({ document: postedTransactions.document })
    .from(postedTransactions)
    .leftJoin(
      transactionCancellations,
      and(
        eq(transactionCancellations.businessId, postedTransactions.businessId),
        eq(transactionCancellations.transactionId, postedTransactions.id),
      ),
    )
    .where(
      and(
        eq(postedTransactions.businessId, ctx.businessId),
        eq(postedTransactions.sourceId, id),
        isNull(transactionCancellations.id),
      ),
    );
  return rows.map((row) => postedTransactionSchema.parse(row.document));
}
async function allocations(tx: Tx, ctx: RequestContext, id: string, outgoing: boolean) {
  const rows = await tx
    .select({ amount: paymentAllocations.amountPaise })
    .from(paymentAllocations)
    .leftJoin(
      transactionCancellations,
      and(
        eq(transactionCancellations.businessId, paymentAllocations.businessId),
        eq(transactionCancellations.transactionId, paymentAllocations.paymentId),
      ),
    )
    .where(
      and(
        eq(paymentAllocations.businessId, ctx.businessId),
        eq(outgoing ? paymentAllocations.paymentId : paymentAllocations.transactionId, id),
        isNull(transactionCancellations.id),
      ),
    );
  return sumPaise(rows.map((row) => row.amount));
}
async function response(tx: Tx, ctx: RequestContext, value: PostedTransaction) {
  const cancelled = await cancellation(tx, ctx, value.id);
  const isInvoice = invoiceKind(value.kind);
  const isPayment = paymentKind(value.kind);
  const allocated = await allocations(tx, ctx, value.id, isPayment);
  const credits = isInvoice
    ? sumPaise((await activeReturns(tx, ctx, value.id)).map((row) => row.totals.totalPaise))
    : 0;
  const initial = isInvoice ? sumPaise(value.payments.map((row) => row.amountPaise)) : 0;
  const settledPaise =
    cancelled || !isInvoice
      ? 0
      : Math.min(value.totals.totalPaise, sumPaise([initial, allocated, credits]));
  const remainingPaise =
    cancelled || !isInvoice ? 0 : sumPaise([value.totals.totalPaise, -settledPaise]);
  return transactionResponseSchema.parse({
    transaction: value,
    cancellation: cancelled
      ? { id: cancelled.id, date: cancelled.date, reason: cancelled.reason }
      : null,
    settledPaise,
    remainingPaise,
    isOverdue:
      !cancelled && remainingPaise > 0 && value.dueDate !== null && value.dueDate < today(),
    unallocatedPaise: cancelled || !isPayment ? 0 : sumPaise([value.totals.totalPaise, -allocated]),
    status: cancelled
      ? "cancelled"
      : !isInvoice
        ? "posted"
        : remainingPaise === 0
          ? "paid"
          : settledPaise === 0
            ? "unpaid"
            : "partial",
  });
}
async function checkPayments(tx: Tx, ctx: RequestContext, payments: PostedTransaction["payments"]) {
  for (const payment of payments) {
    if (!payment.bankAccountId) continue;
    const [bank] = await tx
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.businessId, ctx.businessId),
          eq(bankAccounts.id, payment.bankAccountId),
          isNull(bankAccounts.archivedAt),
        ),
      );
    if (!bank) throw badRequest("Choose an active business bank account");
  }
}
async function checkNumber(tx: Tx, ctx: RequestContext, value: PostedTransaction) {
  const [existing] = await tx
    .select({ id: postedTransactions.id })
    .from(postedTransactions)
    .where(
      and(
        eq(postedTransactions.businessId, ctx.businessId),
        eq(postedTransactions.kind, value.kind),
        eq(postedTransactions.number, value.number),
      ),
    );
  if (existing) throw conflict("Transaction number is already in use");
  if (!value.lines.length) return;
  const [device] = ctx.deviceId
    ? await tx
        .select()
        .from(devices)
        .where(and(eq(devices.businessId, ctx.businessId), eq(devices.id, ctx.deviceId)))
    : [];
  if (!device)
    throw badRequest("Sign in with a registered device before posting invoice documents");
  const [year, month] = value.date.split("-").map(Number);
  const prefix = formatInvoiceNumber(device.counterCode, financialYearTag(year!, month!), 1).slice(
    0,
    -4,
  );
  if (
    !value.number.startsWith(prefix) ||
    !/^[0-9]{4,}$/.test(value.number.slice(prefix.length)) ||
    BigInt(value.number.slice(prefix.length)) === 0n
  )
    throw badRequest("Use the registered device invoice series for the document financial year");
  const [invoice] = await tx
    .select({ id: invoices.id })
    .from(invoices)
    .where(and(eq(invoices.businessId, ctx.businessId), eq(invoices.number, value.number)));
  if (invoice) throw conflict("Invoice number is already in use");
}
async function persist(tx: Tx, ctx: RequestContext, value: PostedTransaction) {
  await checkNumber(tx, ctx, value);
  const [row] = await tx
    .insert(postedTransactions)
    .values({
      id: value.id,
      businessId: ctx.businessId,
      partyId: value.partyId,
      kind: value.kind,
      number: value.number,
      date: value.date,
      sourceId: value.sourceId,
      document: value,
    })
    .onConflictDoNothing({ target: postedTransactions.id })
    .returning({ id: postedTransactions.id });
  if (!row) throw conflict("Transaction ID is unavailable");
  if (value.lines.length) {
    const [year, month] = value.date.split("-").map(Number);
    const [invoice] = await tx
      .insert(invoices)
      .values({
        id: value.id,
        businessId: ctx.businessId,
        deviceId: ctx.deviceId!,
        number: value.number,
        finYear: financialYearTag(year!, month!),
        partyId: value.partyId,
        partyNameSnapshot: value.partyNameSnapshot,
        partyGstinSnapshot: value.partyGstinSnapshot,
        supplyType: value.supplyType!,
        ...value.totals,
        issuedAt: new Date(value.date + "T00:00:00+05:30"),
      })
      .onConflictDoNothing({ target: invoices.id })
      .returning({ id: invoices.id });
    if (!invoice) throw conflict("Invoice ID is unavailable");
    for (const [index, line] of value.lines.entries()) {
      const [saved] = await tx
        .insert(invoiceLines)
        .values({ ...line, businessId: ctx.businessId, invoiceId: value.id, lineNo: index + 1 })
        .onConflictDoNothing({ target: invoiceLines.id })
        .returning({ id: invoiceLines.id });
      if (!saved) throw conflict("Invoice line ID is unavailable");
      await postLineStock(
        tx,
        ctx,
        line,
        value.id,
        value.date,
        value.kind,
        transactionDirections[value.kind].stock,
      );
    }
  }
  await tx.insert(ledgerEntries).values({
    id: uuidv7(),
    businessId: ctx.businessId,
    partyId: value.partyId,
    amountPaise: value.balanceEffectPaise,
    kind: value.kind,
    refId: value.id,
    note: value.note,
  });
  // Reject aggregate overflow before committing even when each source fact is safe.
  await readPartyBalance(tx, ctx.businessId, value.partyId, "9999-12-31");
}

function convertedStockQuantity(qtyMilli: number, primaryQtyPerUnitMilli: number) {
  try {
    return primaryStockQuantity(qtyMilli, primaryQtyPerUnitMilli);
  } catch (error) {
    if (error instanceof RangeError) throw badRequest(error.message);
    throw error;
  }
}

type StockAllocations = NonNullable<PostedTransactionLine["stockAllocations"]>;
const stockKey = (row: StockAllocations[number]) => `${row.godownId}:${row.batchId ?? ""}`;

function validateStockAllocations(rows: StockAllocations, qtyMilli: number) {
  if (
    new Set(rows.map(stockKey)).size !== rows.length ||
    rows.reduce((total, row) => total + BigInt(row.qtyMilli), 0n) !== BigInt(qtyMilli)
  )
    throw badRequest(
      "Use unique batch and godown pairs whose quantities add up to the line quantity",
    );
}

function returnStockAllocations(
  original: PostedTransactionLine,
  prior: PostedTransactionLine[],
  line: { qtyMilli: number; stockAllocations?: StockAllocations | undefined },
): StockAllocations | undefined {
  if (!original.stockAllocations) {
    if (line.stockAllocations)
      throw badRequest("Original invoice has no explicit stock allocations");
    return undefined;
  }
  const remaining = original.stockAllocations
    .map((row) => ({
      ...row,
      qtyMilli:
        row.qtyMilli -
        sumPaise(
          prior.flatMap((previous) =>
            (previous.stockAllocations ?? [])
              .filter((allocation) => stockKey(allocation) === stockKey(row))
              .map((allocation) => allocation.qtyMilli),
          ),
        ),
    }))
    .filter((row) => row.qtyMilli > 0);
  const rows =
    line.stockAllocations ??
    (remaining.length === 1
      ? [
          {
            ...remaining[0]!,
            qtyMilli: convertedStockQuantity(
              line.qtyMilli,
              original.primaryQtyPerUnitMilli ?? QTY_SCALE,
            ),
          },
        ]
      : remaining);
  validateStockAllocations(
    rows,
    convertedStockQuantity(line.qtyMilli, original.primaryQtyPerUnitMilli ?? QTY_SCALE),
  );
  if (
    rows.some(
      (row) =>
        row.qtyMilli >
        (remaining.find((available) => stockKey(row) === stockKey(available))?.qtyMilli ?? 0),
    )
  )
    throw conflict("Return quantity exceeds the remaining original allocation");
  return rows;
}

async function postLineStock(
  tx: Tx,
  ctx: RequestContext,
  line: PostedTransactionLine,
  refId: string,
  date: string,
  reason: string,
  direction: number,
) {
  if (line.itemTypeSnapshot === "service" || !direction) return;
  if (line.serialSelections) {
    await postSerialStock(
      tx,
      ctx,
      line.itemId,
      line.serialSelections,
      refId,
      date,
      reason,
      direction,
    );
    return;
  }
  const allocations = line.stockAllocations ?? [
    { godownId: MAIN_GODOWN, batchId: null, qtyMilli: line.stockQtyMilli ?? line.qtyMilli },
  ];
  // Older invoice snapshots never acquire a batch ID. Resolve it only for new movements.
  const conversion = allocations.some((row) => row.batchId === null)
    ? await readBatchConversion(tx, ctx.businessId, line.itemId)
    : undefined;
  if (conversion?.date && date < conversion.date)
    throw conflict("Stock changes to this invoice cannot precede batch conversion");
  for (const allocation of allocations) {
    const row = { ...allocation, batchId: allocation.batchId ?? conversion?.batchId ?? null };
    const godownId = row.godownId === MAIN_GODOWN ? null : row.godownId;
    if (line.stockAllocations || conversion) {
      if (godownId) {
        const [active] = await tx
          .select({ id: godowns.id })
          .from(godowns)
          .where(and(eq(godowns.id, godownId), isNull(godowns.archivedAt)));
        if (!active) throw badRequest("Choose an active godown in this business");
      }
      const movementDay = sql`coalesce(${stockMovements.effectiveDate}, (${stockMovements.createdAt} at time zone 'Asia/Kolkata')::date)`;
      const [stock] = await tx
        .select({
          qty: sql<string>`coalesce(sum(${stockMovements.qtyMilli}), 0)::text`,
          latest: sql<string | null>`max(${movementDay})::text`,
        })
        .from(stockMovements)
        .where(
          and(
            eq(stockMovements.itemId, line.itemId),
            godownId ? eq(stockMovements.godownId, godownId) : isNull(stockMovements.godownId),
            row.batchId ? eq(stockMovements.batchId, row.batchId) : isNull(stockMovements.batchId),
          ),
        );
      if (stock?.latest && stock.latest > date)
        throw conflict("Date precedes the latest stock movement for this allocation");
      if (direction < 0 && BigInt(stock?.qty ?? 0) < BigInt(row.qtyMilli))
        throw conflict("Insufficient stock at the selected godown and batch");
    }
    await tx.insert(stockMovements).values({
      id: uuidv7(),
      businessId: ctx.businessId,
      itemId: line.itemId,
      godownId,
      batchId: row.batchId,
      qtyMilli: direction * row.qtyMilli,
      reason,
      refId,
      effectiveDate: date,
    });
  }
}

export async function prepareInvoice(
  tx: Tx,
  ctx: RequestContext,
  request: ReturnType<typeof createTransactionSchema.parse>,
  creditBalanceAdjustment = 0,
  shippingOverride?: PartyShippingAddress,
) {
  checkDate(request.date);
  const contact = await party(tx, ctx, request.partyId);
  const [business] = await tx.select().from(businesses).where(eq(businesses.id, ctx.businessId));
  if (
    shippingOverride?.stateCode &&
    contact.stateCode &&
    shippingOverride.stateCode !== contact.stateCode
  )
    throw badRequest("Choose a party in the online order delivery state");
  const destinationState = shippingOverride?.stateCode ?? contact.stateCode;
  if (
    business?.stateCode &&
    destinationState &&
    request.supplyType !== (business.stateCode === destinationState ? "intra" : "inter")
  )
    throw badRequest("Supply type conflicts with business and party states");
  await checkPayments(tx, ctx, request.payments);
  const catalogue = await tx
    .select()
    .from(items)
    .where(
      and(
        eq(items.businessId, ctx.businessId),
        inArray(
          items.id,
          request.lines.map((line) => line.itemId),
        ),
        isNull(items.deletedAt),
      ),
    );
  const totals = (() => {
    try {
      return calcInvoiceWithPricing(request.lines, request.supplyType, request);
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError)
        throw badRequest(error.message);
      throw error;
    }
  })();
  const { lines: calculated, pricing, ...amounts } = totals;
  const paid = sumPaise(request.payments.map((row) => row.amountPaise));
  if (paid > amounts.totalPaise)
    throw badRequest("Initial payment exceeds invoice total; record excess as a separate advance");
  const additionalReceivable = sumPaise([amounts.totalPaise, -paid]);
  if (request.kind === "sale" && contact.creditLimitPaise !== null && additionalReceivable > 0) {
    const balance = sumPaise([
      await readPartyBalance(tx, ctx.businessId, contact.id, today()),
      creditBalanceAdjustment,
    ]);
    if (exceedsCreditLimit(balance, additionalReceivable, contact.creditLimitPaise)) {
      throw new AppError(
        409,
        "credit_limit_exceeded",
        "This unpaid sale would exceed the party credit limit",
      );
    }
  }
  const lines = request.lines.map((line, index) => {
    const item = catalogue.find((row) => row.id === line.itemId);
    if (!item) throw badRequest("Choose active items from this business");
    if (
      (item.tracking.mode === "serial" && !line.serialSelections) ||
      (item.tracking.mode === "batch" && !line.stockAllocations)
    )
      throw conflict("Select batches or serials for tracked items");
    const sellingUnit = line.sellingUnit ?? item.unit;
    let primaryQtyPerUnitMilli = QTY_SCALE;
    if (sellingUnit !== item.unit) {
      if (item.type === "service" || sellingUnit !== item.alternativeUnit?.unit)
        throw badRequest(
          "Choose the item's primary unit or configured alternative unit for a product invoice",
        );
      primaryQtyPerUnitMilli = item.alternativeUnit.primaryQtyMilli;
      if (!line.stockAllocations)
        throw badRequest(
          "Alternative-unit invoices require explicit primary-unit stock allocations",
        );
    }
    const stockQtyMilli = convertedStockQuantity(line.qtyMilli, primaryQtyPerUnitMilli);
    let serialNumbersSnapshot;
    if (item.tracking.mode === "serial") {
      if (sellingUnit !== item.unit || line.stockAllocations)
        throw badRequest("Serial invoices require primary units and individual serial selections");
      const selections = line.serialSelections!;
      if (BigInt(selections.length) * BigInt(QTY_SCALE) !== BigInt(stockQtyMilli))
        throw badRequest("Select exactly one serial for each whole item");
      const serials = item.tracking.serials;
      serialNumbersSnapshot = selections.map((selection) => {
        const serial = serials.find((row) => row.id === selection.serialId);
        if (!serial) throw badRequest("Serial does not belong to this item");
        return { serialId: serial.id, number: serial.number };
      });
    } else if (line.serialSelections) {
      throw badRequest("Choose serial selections only for serialised items");
    }
    if (line.stockAllocations) {
      if (item.type === "service")
        throw badRequest("Stock allocations are supported only on product invoices");
      validateStockAllocations(line.stockAllocations, stockQtyMilli);
      for (const allocation of line.stockAllocations) {
        if (item.tracking.mode === "batch") {
          if (
            !item.tracking.batches.some(
              (batch) => batch.id === allocation.batchId && !batch.archivedAt,
            )
          )
            throw badRequest("Choose an active batch for this item");
        } else if (allocation.batchId) {
          throw badRequest("Unbatched items cannot specify a batch");
        }
      }
    }
    if (calculated[index]!.taxablePaise < 0) throw badRequest("Line discount exceeds line amount");
    return {
      ...line,
      ...calculated[index]!,
      nameSnapshot: item.name,
      hsnSnapshot: item.hsn,
      unitSnapshot: sellingUnit,
      primaryUnitSnapshot: item.unit,
      primaryQtyPerUnitMilli,
      stockQtyMilli,
      itemTypeSnapshot: item.type,
      ...(serialNumbersSnapshot ? { serialNumbersSnapshot } : {}),
      ...(item.tracking.mode === "batch"
        ? {
            batchSnapshots: item.tracking.batches
              .filter((batch) =>
                line.stockAllocations?.some((allocation) => allocation.batchId === batch.id),
              )
              .map((batch) => ({
                batchId: batch.id,
                number: batch.number,
                manufacturedOn: batch.manufacturedOn,
                expiresOn: batch.expiresOn,
                salePricePaise: batch.salePricePaise,
                purchasePricePaise: batch.purchasePricePaise,
                salePriceIncludesTax: batch.salePriceIncludesTax,
                purchasePriceIncludesTax: batch.purchasePriceIncludesTax,
              })),
          }
        : {}),
      sourceLineId: null,
    };
  });
  const {
    mutationId: _mutationId,
    roundOff: _roundOff,
    invoiceDiscount: _invoiceDiscount,
    additionalCharges: _additionalCharges,
    manualRoundOffPaise: _manualRoundOffPaise,
    ...documentInput
  } = request;
  const shippingId = shippingOverride
    ? null
    : request.shippingAddressId === undefined
      ? contact.shipping.defaultAddressId
      : request.shippingAddressId;
  const shipping = contact.shipping.addresses.find((address) => address.id === shippingId);
  if (shippingId && !shipping) throw badRequest("Choose a saved shipping address for this party");
  const value = postedTransactionSchema.parse({
    ...documentInput,
    shippingAddressId: shippingId ?? null,
    shippingAddressSnapshot: shippingOverride ?? shipping ?? null,
    businessId: ctx.businessId,
    createdByUserId: ctx.userId,
    deviceId: ctx.deviceId,
    partyNameSnapshot: contact.name,
    partyGstinSnapshot: contact.gstin,
    partyAddressSnapshot: contact.address,
    sourceId: null,
    lines,
    totals: amounts,
    ...(pricing ? { pricing } : {}),
    balanceEffectPaise: transactionBalanceEffect(
      request.kind,
      sumPaise([amounts.totalPaise, -paid]),
    ),
    createdAt: new Date().toISOString(),
  });
  return value;
}

export function createTransaction(ctx: RequestContext, input: CreateTransactionInput) {
  const request = createTransactionSchema.parse(input);
  checkDate(request.date);
  return writePartyResource(
    ctx,
    "transaction.create.v1",
    request.id,
    request,
    transactionResponseSchema,
    (tx) => postInvoiceInTransaction(tx, ctx, request),
  );
}

/** The caller owns the tenant transaction and business write lock. */
export async function postInvoiceInTransaction(
  tx: Tx,
  ctx: RequestContext,
  request: ReturnType<typeof createTransactionSchema.parse>,
  shippingOverride?: PartyShippingAddress,
) {
  const value = await prepareInvoice(tx, ctx, request, 0, shippingOverride);
  await persist(tx, ctx, value);
  return { response: await response(tx, ctx, value), events: [event(value.id, value)] };
}

async function allocate(
  tx: Tx,
  ctx: RequestContext,
  payment: PostedTransaction,
  rows: { transactionId: string; amountPaise: number }[],
  date: string,
) {
  if (!paymentKind(payment.kind)) throw badRequest("Transaction is not a standalone payment");
  if (await cancellation(tx, ctx, payment.id)) throw conflict("Payment is cancelled");
  const paymentDependencyDate = await latestSettlementDate(tx, ctx.businessId, payment.id);
  if (paymentDependencyDate && date < paymentDependencyDate)
    throw conflict("Allocation cannot precede an existing payment settlement");
  const used = await allocations(tx, ctx, payment.id, true);
  const amount = sumPaise(rows.map((row) => row.amountPaise));
  if (sumPaise([used, amount]) > payment.totals.totalPaise)
    throw conflict("Allocations exceed the available payment");
  const events = [];
  for (const row of rows) {
    const target = await document(tx, ctx, row.transactionId);
    if (date < payment.date || date < target.date)
      throw badRequest("Allocation date cannot precede the payment or invoice");
    if (
      target.partyId !== payment.partyId ||
      target.kind !== (payment.kind === "payment-in" ? "sale" : "purchase")
    )
      throw badRequest("Allocate to an invoice of the same party and payment direction");
    const invoiceDependencyDate = await latestSettlementDate(tx, ctx.businessId, target.id);
    if (invoiceDependencyDate && date < invoiceDependencyDate)
      throw conflict("Allocation cannot precede an existing invoice settlement or reversal");
    const current = await response(tx, ctx, target);
    if (current.cancellation || row.amountPaise > current.remainingPaise)
      throw conflict("Allocation exceeds the active invoice pending amount");
    const [allocation] = await tx
      .insert(paymentAllocations)
      .values({
        id: uuidv7(),
        businessId: ctx.businessId,
        paymentId: payment.id,
        transactionId: target.id,
        date,
        amountPaise: row.amountPaise,
      })
      .returning();
    events.push(
      event(
        allocation!.id,
        { ...allocation!, createdAt: allocation!.createdAt.toISOString() },
        "payment-allocation",
      ),
    );
  }
  return {
    response: paymentAllocationResponseSchema.parse({
      paymentId: payment.id,
      allocatedPaise: sumPaise([used, amount]),
      unallocatedPaise: sumPaise([payment.totals.totalPaise, -used, -amount]),
    }),
    events,
  };
}
export function createPayment(ctx: RequestContext, input: CreateTransactionPaymentInput) {
  const request = createTransactionPaymentSchema.parse(input);
  checkDate(request.date);
  return writePartyResource(
    ctx,
    "payment.create.v1",
    request.id,
    request,
    transactionResponseSchema,
    async (tx) => {
      const contact = await party(tx, ctx, request.partyId);
      await checkPayments(tx, ctx, request.payments);
      const amount = sumPaise(request.payments.map((row) => row.amountPaise));
      const value = postedTransactionSchema.parse({
        id: request.id,
        businessId: ctx.businessId,
        createdByUserId: ctx.userId,
        deviceId: ctx.deviceId,
        partyId: contact.id,
        kind: request.kind,
        number: request.number,
        date: request.date,
        note: request.note,
        partyNameSnapshot: contact.name,
        partyGstinSnapshot: contact.gstin,
        partyAddressSnapshot: contact.address,
        dueDate: null,
        supplyType: null,
        sourceId: null,
        lines: [],
        payments: request.payments,
        totals: { ...zeroTotals, subTotalPaise: amount, totalPaise: amount },
        balanceEffectPaise: transactionBalanceEffect(request.kind, amount),
        createdAt: new Date().toISOString(),
      });
      await persist(tx, ctx, value);
      const allocation = await allocate(tx, ctx, value, request.allocations, request.date);
      return {
        response: await response(tx, ctx, value),
        events: [event(value.id, value), ...allocation.events],
      };
    },
  );
}
export function allocatePayment(ctx: RequestContext, id: string, input: AllocatePaymentInput) {
  const request = allocatePaymentSchema.parse(input);
  const date = request.date ?? today();
  checkDate(date);
  return writePartyResource(
    ctx,
    "payment.allocate.v1",
    id,
    request,
    paymentAllocationResponseSchema,
    async (tx) => {
      const payment = await document(tx, ctx, id);
      return allocate(tx, ctx, payment, request.allocations, date);
    },
  );
}

export function createReturn(ctx: RequestContext, input: CreateTransactionReturnInput) {
  const request = createTransactionReturnSchema.parse(input);
  checkDate(request.date);
  return writePartyResource(
    ctx,
    "transaction.return.v1",
    request.id,
    request,
    transactionResponseSchema,
    async (tx) => {
      const source = await document(tx, ctx, request.sourceId);
      if (!invoiceKind(source.kind))
        throw badRequest("Returns require an original sales or purchase invoice");
      if (await cancellation(tx, ctx, source.id)) throw conflict("Original invoice is cancelled");
      if (request.date < source.date) throw badRequest("Return date precedes original invoice");
      const revisionDate = await latestRevisionDate(tx, ctx.businessId, source.id);
      if (revisionDate && request.date < revisionDate)
        throw conflict("Return date precedes the latest invoice revision");
      await party(tx, ctx, source.partyId);
      const prior = await activeReturns(tx, ctx, source.id);
      const lines: PostedTransactionLine[] = request.lines.map((line) => {
        const original = source.lines.find((row) => row.id === line.sourceLineId);
        if (!original) throw badRequest("Return line does not belong to the original invoice");
        const previousLines = prior
          .flatMap((row) => row.lines)
          .filter((row) => row.sourceLineId === original.id);
        const calculated = (() => {
          try {
            return prorateInvoiceLine(original, previousLines, line.qtyMilli);
          } catch (error) {
            if (error instanceof RangeError || error instanceof TypeError)
              throw badRequest(error.message);
            throw error;
          }
        })();
        let serialSelections: PostedTransactionLine["serialSelections"];
        if (original.serialSelections) {
          if (line.stockAllocations)
            throw badRequest("Serial returns require individual serial selections");
          const remaining = original.serialSelections.filter(
            (selection) =>
              !previousLines.some((previous) =>
                previous.serialSelections?.some((row) => row.serialId === selection.serialId),
              ),
          );
          serialSelections = line.serialSelections ?? remaining;
          if (BigInt(serialSelections.length) * BigInt(QTY_SCALE) !== BigInt(line.qtyMilli))
            throw badRequest("Select the exact serials for a partial return");
          if (
            serialSelections.some(
              (selection) =>
                !remaining.some(
                  (row) =>
                    row.serialId === selection.serialId && row.godownId === selection.godownId,
                ),
            )
          )
            throw conflict("Return only remaining original serials to their original godowns");
        } else if (line.serialSelections) {
          throw badRequest("Original invoice has no serial selections");
        }
        const stockAllocations = returnStockAllocations(original, previousLines, line);
        return {
          ...original,
          stockAllocations,
          id: line.id,
          sourceLineId: original.id,
          ...(serialSelections
            ? {
                serialSelections,
                serialNumbersSnapshot: original.serialNumbersSnapshot?.filter((serial) =>
                  serialSelections.some((selection) => selection.serialId === serial.serialId),
                ),
              }
            : {}),
          qtyMilli: line.qtyMilli,
          ...(original.stockQtyMilli === undefined
            ? {}
            : {
                stockQtyMilli: convertedStockQuantity(
                  line.qtyMilli,
                  original.primaryQtyPerUnitMilli ?? QTY_SCALE,
                ),
              }),
          ...calculated,
        };
      });
      const pricedReturn = source.pricing
        ? summarizeInvoicePricing(lines, source.pricing)
        : undefined;
      const totals =
        pricedReturn?.totals ??
        (() => {
          const sum = (
            key:
              "taxablePaise" | "cgstPaise" | "sgstPaise" | "igstPaise" | "cessPaise" | "totalPaise",
          ) => sumPaise(lines.map((row) => row[key]));
          const subTotalPaise = sum("totalPaise");
          const priorSubtotal = sumPaise(prior.map((row) => row.totals.subTotalPaise));
          const availableSubtotal = sumPaise([source.totals.subTotalPaise, -priorSubtotal]);
          const availableRoundOff = sumPaise([
            source.totals.roundOffPaise,
            ...prior.map((row) => -row.totals.roundOffPaise),
          ]);
          const roundOffPaise =
            availableSubtotal === 0
              ? 0
              : mulDiv(availableRoundOff, subTotalPaise, availableSubtotal);
          return {
            taxablePaise: sum("taxablePaise"),
            cgstPaise: sum("cgstPaise"),
            sgstPaise: sum("sgstPaise"),
            igstPaise: sum("igstPaise"),
            cessPaise: sum("cessPaise"),
            subTotalPaise,
            roundOffPaise,
            totalPaise: sumPaise([subTotalPaise, roundOffPaise]),
          };
        })();
      const kind = source.kind === "sale" ? "sales-return" : "purchase-return";
      const value = postedTransactionSchema.parse({
        ...source,
        id: request.id,
        createdByUserId: ctx.userId,
        deviceId: ctx.deviceId,
        kind,
        version: 1,
        number: request.number,
        date: request.date,
        note: request.note,
        dueDate: null,
        sourceId: source.id,
        lines,
        payments: [],
        totals,
        ...(pricedReturn ? { pricing: pricedReturn.pricing } : {}),
        balanceEffectPaise: transactionBalanceEffect(kind, totals.totalPaise),
        createdAt: new Date().toISOString(),
      });
      await persist(tx, ctx, value);
      return { response: await response(tx, ctx, value), events: [event(value.id, value)] };
    },
  );
}

export function cancelTransaction(ctx: RequestContext, id: string, input: CancelTransactionInput) {
  const request = cancelTransactionSchema.parse(input);
  checkDate(request.date);
  return writePartyResource(
    ctx,
    "transaction.cancel.v1",
    id,
    request,
    transactionResponseSchema,
    async (tx) => {
      const source = await document(tx, ctx, id);
      if (await cancellation(tx, ctx, id)) throw conflict("Transaction is already cancelled");
      if (request.date < source.date) throw badRequest("Cancellation date precedes transaction");
      const dependencyDate = await latestSettlementDate(tx, ctx.businessId, id);
      if (dependencyDate && request.date < dependencyDate)
        throw conflict("Cancellation cannot precede a linked settlement or reversal");
      if (
        invoiceKind(source.kind) &&
        ((await activeReturns(tx, ctx, id)).length || (await allocations(tx, ctx, id, false)))
      )
        throw conflict(
          "Cancel linked returns and allocated payments before cancelling this invoice",
        );
      const [saved] = await tx
        .insert(transactionCancellations)
        .values({
          id: request.id,
          businessId: ctx.businessId,
          transactionId: id,
          date: request.date,
          reason: request.reason,
        })
        .onConflictDoNothing({ target: transactionCancellations.id })
        .returning({ id: transactionCancellations.id });
      if (!saved) throw conflict("Cancellation ID is unavailable");
      await tx.insert(ledgerEntries).values({
        id: uuidv7(),
        businessId: ctx.businessId,
        partyId: source.partyId,
        amountPaise: -source.balanceEffectPaise,
        kind: "reversal",
        refId: request.id,
        note: request.reason,
      });
      for (const line of source.lines)
        await postLineStock(
          tx,
          ctx,
          line,
          request.id,
          request.date,
          "reversal",
          -transactionDirections[source.kind].stock,
        );
      await readPartyBalance(tx, ctx.businessId, source.partyId, "9999-12-31");
      return {
        response: await response(tx, ctx, source),
        events: [event(request.id, { ...request, transactionId: id }, "transaction-cancellation")],
      };
    },
  );
}
export function getTransaction(ctx: RequestContext, id: string) {
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx);
    return response(tx, ctx, await document(tx, ctx, id));
  });
}
export function listTransactions(ctx: RequestContext, input: TransactionsQuery) {
  const query = transactionsQuerySchema.parse(input);
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx);
    if (query.partyId) await party(tx, ctx, query.partyId, false);
    const result = await readTransactionList(tx, ctx.businessId, query, today());
    const transactions = [];
    for (const row of result.rows)
      transactions.push(await response(tx, ctx, postedTransactionSchema.parse(row.document)));
    return transactionsResponseSchema.parse({
      transactions,
      totalCount: result.totalCount,
      summary: result.summary,
      page: query.page,
      perPage: query.perPage,
    });
  });
}
export function getPartyBalance(ctx: RequestContext, id: string, input: PartyBalanceQuery) {
  const { asOfDate = today() } = partyBalanceQuerySchema.parse(input);
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx);
    await party(tx, ctx, id, false);
    const balancePaise = await readPartyBalance(tx, ctx.businessId, id, asOfDate);
    return partyBalanceResponseSchema.parse({
      partyId: id,
      asOfDate,
      balancePaise,
      receivablePaise: Math.max(0, balancePaise),
      payablePaise: Math.max(0, -balancePaise),
    });
  });
}

export function getPartyLedger(ctx: RequestContext, id: string, input: PartyLedgerQuery) {
  const {
    startDate = "0001-01-01",
    endDate = today(),
    page,
    perPage,
  } = partyLedgerQuerySchema.parse(input);
  if (startDate > endDate) throw badRequest("Invalid ledger date range");
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx);
    await party(tx, ctx, id, false);
    return partyLedgerResponseSchema.parse(
      await readPartyLedger(tx, ctx.businessId, id, startDate, endDate, page, perPage),
    );
  });
}

export function reviseInvoice(ctx: RequestContext, id: string, input: ReviseInvoiceInput) {
  const request = reviseInvoiceSchema.parse(input);
  checkDate(request.effectiveDate);
  return writePartyResource(
    ctx,
    "invoice.revise.v1",
    id,
    request,
    transactionResponseSchema,
    async (tx) => {
      const source = await document(tx, ctx, id);
      if (source.kind !== "sale")
        throw badRequest("Only sales invoices support revisions currently");
      if (source.version !== request.baseVersion)
        throw conflict("Invoice changed; reload its latest version");
      if (await cancellation(tx, ctx, id)) throw conflict("Cancelled invoices cannot be edited");
      const dependencies = await latestSettlementDate(tx, ctx.businessId, id);
      if (
        request.effectiveDate < source.date ||
        (dependencies && request.effectiveDate < dependencies)
      )
        throw conflict("Revision date precedes invoice history");
      const [returned] = await tx
        .select({ id: postedTransactions.id })
        .from(postedTransactions)
        .where(
          and(
            eq(postedTransactions.businessId, ctx.businessId),
            eq(postedTransactions.sourceId, id),
          ),
        )
        .limit(1);
      if (source.payments.length || (await allocations(tx, ctx, id, false)) || returned)
        throw conflict(
          "Invoice edits require no initial payments, active allocations or return history",
        );
      const [editingDevice] = ctx.deviceId
        ? await tx
            .select({ id: devices.id })
            .from(devices)
            .where(and(eq(devices.businessId, ctx.businessId), eq(devices.id, ctx.deviceId)))
        : [];
      if (!editingDevice) throw badRequest("Register a device before editing invoices");
      const lines = await Promise.all(request.invoice.lines.map(async (line) => {
        const original = source.lines.find((row) => row.id === line.id && row.itemId === line.itemId);
        if (!original || original.itemTypeSnapshot === "service" || original.serialSelections ||
          original.stockAllocations?.every((allocation) => allocation.batchId !== null))
          return line;
        if (line.stockAllocations?.every((allocation) => allocation.batchId !== null)) return line;
        const conversion = await readBatchConversion(tx, ctx.businessId, line.itemId);
        if (!conversion?.batchId) return line;
        // A caller that edits an older line can still send its original untracked allocation.
        // If it had an explicit allocation, require the replacement quantities and locations.
        const allocations = line.stockAllocations ?? (original.stockAllocations || !conversion.batchId
          ? undefined
          : [{ godownId: MAIN_GODOWN, batchId: null, qtyMilli: line.qtyMilli }]);
        return allocations ? {
          ...line, stockAllocations: allocations.map((allocation) => ({
            ...allocation, batchId: allocation.batchId ?? conversion.batchId,
          })),
        } : line;
      }));
      const normalized = createTransactionSchema.parse({
        ...request.invoice,
        lines,
        id,
        mutationId: request.mutationId,
        partyId: source.partyId,
        number: source.number,
        date: source.date,
        kind: "sale",
        payments: [],
      });
      // Online orders carry a shipping snapshot independent of the party address book.
      const externalShipping =
        source.shippingAddressId === null
          ? (source.shippingAddressSnapshot ?? undefined)
          : undefined;
      if (externalShipping && request.invoice.shippingAddressId)
        throw badRequest("This invoice uses the original online order delivery address");
      const prepared = await prepareInvoice(
        tx,
        ctx,
        normalized,
        -source.balanceEffectPaise,
        externalShipping,
      );
      const value = postedTransactionSchema.parse({
        ...prepared,
        lines: prepared.lines.map((line) =>
          line.itemTypeSnapshot !== "service" && !line.stockAllocations && !line.serialSelections
            ? {
                ...line,
                stockAllocations: [
                  {
                    godownId: MAIN_GODOWN,
                    batchId: null,
                    qtyMilli: line.stockQtyMilli ?? line.qtyMilli,
                  },
                ],
              }
            : line,
        ),
        version: source.version + 1,
        createdAt: source.createdAt,
        createdByUserId: source.createdByUserId,
        deviceId: source.deviceId,
      });
      // Free the original allocation and apply the replacement in the same transaction.
      // Both facts use the correction date, never rewrite past stock history.
      for (const line of source.lines)
        await postLineStock(
          tx,
          ctx,
          line,
          request.id,
          request.effectiveDate,
          "invoice-edit-reversal",
          1,
        );
      for (const line of value.lines)
        await postLineStock(tx, ctx, line, request.id, request.effectiveDate, "sale", -1);
      const [saved] = await tx
        .insert(invoiceRevisions)
        .values({
          id: request.id,
          businessId: ctx.businessId,
          transactionId: id,
          version: value.version,
          effectiveDate: request.effectiveDate,
          reason: request.reason,
          actorId: ctx.userId,
          document: value,
        })
        .onConflictDoNothing({ target: invoiceRevisions.id })
        .returning({ id: invoiceRevisions.id });
      if (!saved) throw conflict("Revision ID is unavailable");
      await tx.insert(ledgerEntries).values({
        id: uuidv7(),
        businessId: ctx.businessId,
        partyId: source.partyId,
        amountPaise: sumPaise([value.balanceEffectPaise, -source.balanceEffectPaise]),
        kind: "invoice-edit",
        refId: request.id,
        note: request.reason,
      });
      await readPartyBalance(tx, ctx.businessId, source.partyId, "9999-12-31");
      return {
        response: await response(tx, ctx, value),
        events: [
          {
            entity: "transaction",
            entityId: id,
            op: "update" as const,
            version: value.version,
            payload: value,
          },
          event(
            request.id,
            {
              transactionId: id,
              version: value.version,
              effectiveDate: request.effectiveDate,
              reason: request.reason,
              actorId: ctx.userId,
              transaction: value,
            },
            "invoice-revision",
          ),
        ],
      };
    },
  );
}
export function invoiceHistory(ctx: RequestContext, id: string, input: InvoiceHistoryQuery) {
  const query = invoiceHistoryQuerySchema.parse(input);
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    await requireCurrentMember(tx, ctx);
    const current = await document(tx, ctx, id);
    if (current.kind !== "sale") throw badRequest("History is supported for sales invoices");
    const result = await revisionHistoryRows(tx, ctx.businessId, id, query);
    return invoiceHistoryResponseSchema.parse({
      transactionId: id,
      currentVersion: current.version,
      ...query,
      totalCount: current.version,
      revisions: result.rows.map((r) => ({
        id: r.id,
        version: r.version,
        effectiveDate: r.effective_date,
        reason: r.reason,
        actorId: r.actor_id,
        createdAt: new Date(r.created_at as string).toISOString(),
        transaction: postedTransactionSchema.parse(r.document),
      })),
    });
  });
}
