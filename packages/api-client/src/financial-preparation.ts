import {
  postedTransactionSchema,
  type createTransactionSchema,
  type createTransactionReturnSchema,
  type PostedTransaction,
  type partySchema,
  type itemSchema,
  type PartyShippingAddress,
  type PostedTransactionLine,
} from "@pos/contracts";
import {
  calcInvoiceWithPricing,
  primaryStockQuantity,
  QTY_SCALE,
  sumPaise,
  transactionBalanceEffect,
  exceedsCreditLimit,
  prorateInvoiceLine,
  summarizeInvoicePricing,
  mulDiv,
} from "@pos/domain";
export class FinancialValidationError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
const badRequest = (message: string) => new FinancialValidationError(400, "bad_request", message);
const conflict = (message: string) => new FinancialValidationError(409, "conflict", message);
const AppError = FinancialValidationError;
export function convertedStockQuantity(qtyMilli: number, primaryQtyPerUnitMilli: number) {
  try {
    return primaryStockQuantity(qtyMilli, primaryQtyPerUnitMilli);
  } catch (error) {
    if (error instanceof RangeError) throw badRequest(error.message);
    throw error;
  }
}

type StockAllocations = NonNullable<PostedTransactionLine["stockAllocations"]>;
const stockKey = (row: StockAllocations[number]) => `${row.godownId}:${row.batchId ?? ""}`;

export function validateStockAllocations(rows: StockAllocations, qtyMilli: number) {
  if (
    new Set(rows.map(stockKey)).size !== rows.length ||
    rows.reduce((total, row) => total + BigInt(row.qtyMilli), 0n) !== BigInt(qtyMilli)
  )
    throw badRequest(
      "Use unique batch and godown pairs whose quantities add up to the line quantity",
    );
}

export function remainingReturnLine(
  original: PostedTransactionLine,
  prior: PostedTransactionLine[],
) {
  return {
    qtyMilli: sumPaise([original.qtyMilli, ...prior.map((row) => -row.qtyMilli)]),
    stockAllocations: original.stockAllocations
      ?.map((row) => ({
        ...row,
        qtyMilli: sumPaise([
          row.qtyMilli,
          ...prior.flatMap((previous) =>
            (previous.stockAllocations ?? [])
              .filter((part) => stockKey(part) === stockKey(row))
              .map((part) => -part.qtyMilli),
          ),
        ]),
      }))
      .filter((row) => row.qtyMilli > 0),
    serialSelections: original.serialSelections?.filter(
      (selection) =>
        !prior.some((previous) =>
          previous.serialSelections?.some((row) => row.serialId === selection.serialId),
        ),
    ),
  };
}

export function returnStockAllocations(
  original: PostedTransactionLine,
  prior: PostedTransactionLine[],
  line: { qtyMilli: number; stockAllocations?: StockAllocations | undefined },
): StockAllocations | undefined {
  if (!original.stockAllocations) {
    if (line.stockAllocations)
      throw badRequest("Original invoice has no explicit stock allocations");
    return undefined;
  }
  const remaining = remainingReturnLine(original, prior).stockAllocations!;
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

export function prepareInvoiceSnapshot(options: {
  request: ReturnType<typeof createTransactionSchema.parse>;
  contact: ReturnType<typeof partySchema.parse>;
  catalogue: Pick<
    ReturnType<typeof itemSchema.parse>,
    "id" | "name" | "type" | "unit" | "alternativeUnit" | "tracking" | "hsn"
  >[];
  ctx: { businessId: string; userId: string; deviceId: string | null };
  businessState: number | null;
  today: string;
  now: string;
  balancePaise: number;
  creditBalanceAdjustment?: number;
  shippingOverride?: PartyShippingAddress;
}) {
  const {
    request,
    contact,
    catalogue,
    ctx,
    businessState,
    today,
    now,
    balancePaise,
    creditBalanceAdjustment = 0,
    shippingOverride,
  } = options;
  if (request.date > today) throw badRequest("Transactions cannot be posted in the future");
  if (contact.archivedAt) throw conflict("Restore the party before posting transactions");
  if (
    shippingOverride?.stateCode &&
    contact.stateCode &&
    shippingOverride.stateCode !== contact.stateCode
  )
    throw badRequest("Choose a party in the online order delivery state");
  const destinationState = shippingOverride?.stateCode ?? contact.stateCode;
  if (
    businessState &&
    destinationState &&
    request.supplyType !== (businessState === destinationState ? "intra" : "inter")
  )
    throw badRequest("Supply type conflicts with business and party states");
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
    const balance = sumPaise([balancePaise, creditBalanceAdjustment]);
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
    createdAt: now,
  });
  return value;
}

/** Exact linked-return snapshot shared by server and offline adapters. */
export function prepareReturnSnapshot(options: {
  source: PostedTransaction;
  prior: PostedTransaction[];
  request: ReturnType<typeof createTransactionReturnSchema.parse>;
  ctx: { userId: string; deviceId: string | null };
  now: string;
}) {
  const { source, prior, request, ctx, now } = options;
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
      const remaining = remainingReturnLine(original, previousLines).serialSelections!;
      serialSelections = line.serialSelections ?? remaining;
      if (BigInt(serialSelections.length) * BigInt(QTY_SCALE) !== BigInt(line.qtyMilli))
        throw badRequest("Select the exact serials for a partial return");
      if (
        serialSelections.some(
          (selection) =>
            !remaining.some(
              (row) => row.serialId === selection.serialId && row.godownId === selection.godownId,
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
  const pricedReturn = source.pricing ? summarizeInvoicePricing(lines, source.pricing) : undefined;
  const totals =
    pricedReturn?.totals ??
    (() => {
      const sum = (
        key: "taxablePaise" | "cgstPaise" | "sgstPaise" | "igstPaise" | "cessPaise" | "totalPaise",
      ) => sumPaise(lines.map((row) => row[key]));
      const subTotalPaise = sum("totalPaise");
      const priorSubtotal = sumPaise(prior.map((row) => row.totals.subTotalPaise));
      const availableSubtotal = sumPaise([source.totals.subTotalPaise, -priorSubtotal]);
      const availableRoundOff = sumPaise([
        source.totals.roundOffPaise,
        ...prior.map((row) => -row.totals.roundOffPaise),
      ]);
      const roundOffPaise =
        availableSubtotal === 0 ? 0 : mulDiv(availableRoundOff, subTotalPaise, availableSubtotal);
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
    createdAt: now,
  });

  return value;
}
