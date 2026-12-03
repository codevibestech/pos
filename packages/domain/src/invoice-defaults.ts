import { applyRate, mulDiv, primaryStockQuantity, QTY_SCALE } from "./money.ts";

/** Catalogue rate is per primary unit; the returned rate is per invoice unit. */
export function invoiceUnitRate(ratePaise: number, primaryQtyPerUnitMilli = QTY_SCALE) {
  if (
    !Number.isSafeInteger(ratePaise) ||
    ratePaise < 0 ||
    !Number.isSafeInteger(primaryQtyPerUnitMilli) ||
    primaryQtyPerUnitMilli <= 0
  )
    throw new RangeError("Invalid unit price or conversion");
  return mulDiv(ratePaise, primaryQtyPerUnitMilli, QTY_SCALE);
}
export function defaultInvoiceLineDiscount(
  qtyMilli: number,
  ratePaise: number,
  preset: { kind: "percent"; basisPoints: number } | { kind: "fixed"; amountPaise: number } | null,
  beforeTaxInvoiceDiscount = false,
) {
  if (!preset || beforeTaxInvoiceDiscount) return 0;
  return preset.kind === "percent"
    ? applyRate(mulDiv(qtyMilli, ratePaise, QTY_SCALE), preset.basisPoints)
    : preset.amountPaise;
}
/** Calendar-only UTC arithmetic, independent of the client's timezone or clock. */
export function invoiceDueDate(date: string, days: number) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(days) || days < 0 || days > 9999)
    throw new RangeError("Invalid payment terms");
  const value = new Date(date + "T00:00:00Z");
  if (!Number.isFinite(value.getTime()) || value.toISOString().slice(0, 10) !== date)
    throw new RangeError("Invalid invoice date");
  value.setUTCDate(value.getUTCDate() + days);
  const result = value.toISOString().slice(0, 10);
  if (!/^\d{4}-/.test(result)) throw new RangeError("Due date exceeds supported calendar");
  return result;
}

export interface InvoiceCatalogueDefaults {
  type: "product" | "service";
  unit: string;
  alternativeUnit: { unit: string; primaryQtyMilli: number } | null;
  salePricePaise: number;
  purchasePricePaise: number;
  priceIsInclusive: number;
  salePriceIncludesTax?: boolean | null | undefined;
  purchasePriceIncludesTax?: boolean | null | undefined;
  gstRateBp: number;
  cessRateBp: number;
  salesDiscount:
    { kind: "percent"; basisPoints: number } | { kind: "fixed"; amountPaise: number } | null;
  tracking:
    | { mode: "none" }
    | { mode: "serial" }
    | {
        mode: "batch";
        batches: {
          id: string;
          archivedAt: string | null;
          salePricePaise: number | null;
          purchasePricePaise: number | null;
          salePriceIncludesTax: boolean;
          purchasePriceIncludesTax: boolean;
        }[];
      };
}
export interface InvoiceDefaultSelection {
  qtyMilli: number;
  sellingUnit?: string | undefined;
  ratePaise?: number | undefined;
  gstRateBp?: number | undefined;
  cessRateBp?: number | undefined;
  discountPaise?: number | undefined;
  rateIsInclusive?: boolean | undefined;
  stockAllocations?: { batchId: string | null }[] | undefined;
}
export function resolveInvoiceCatalogueDefaults(
  item: InvoiceCatalogueDefaults,
  line: InvoiceDefaultSelection,
  kind: "sale" | "purchase",
  beforeTax = false,
  policy?: InvoiceSalePricePolicy,
) {
  const conversion =
    !line.sellingUnit || line.sellingUnit === item.unit
      ? QTY_SCALE
      : item.alternativeUnit?.unit === line.sellingUnit
        ? item.alternativeUnit.primaryQtyMilli
        : undefined;
  if (!conversion || (item.type === "service" && conversion !== QTY_SCALE))
    throw new RangeError("Choose the primary or configured alternative unit");
  let price = kind === "sale" ? item.salePricePaise : item.purchasePricePaise;
  let inclusive =
    (kind === "sale" ? item.salePriceIncludesTax : item.purchasePriceIncludesTax) ??
    (item.priceIsInclusive === 1);
  let source: "regular" | "batch" | "wholesale" | "party" | "override" = "regular";
  if (kind === "sale" && item.tracking.mode !== "batch" && policy) {
    const chosen = selectInvoiceSalePrice(policy, primaryStockQuantity(line.qtyMilli, conversion));
    if (chosen) {
      price = chosen.pricePaise;
      inclusive = chosen.priceIncludesTax;
      source = chosen.source;
    }
  }
  if (item.tracking.mode === "batch" && line.stockAllocations?.length) {
    const tracking = item.tracking;
    const batches = line.stockAllocations.map((row) =>
      tracking.batches.find((batch) => batch.id === row.batchId && !batch.archivedAt),
    );
    if (batches.some((batch) => !batch))
      throw new RangeError("Choose active batches for this item");
    const prices = batches.map((batch) =>
      kind === "sale" ? (batch!.salePricePaise ?? price) : (batch!.purchasePricePaise ?? price),
    );
    const includes = batches.map((batch) =>
      kind === "sale" ? batch!.salePriceIncludesTax : batch!.purchasePriceIncludesTax,
    );
    if (
      (new Set(prices).size > 1 && line.ratePaise === undefined) ||
      (new Set(includes).size > 1 && line.rateIsInclusive === undefined)
    )
      throw new RangeError(
        "Mixed batch prices or tax modes require an explicit line price and tax mode",
      );
    source = "batch";
    price = prices[0]!;
    inclusive = includes[0]!;
  }
  const ratePaise = line.ratePaise ?? invoiceUnitRate(price, conversion);
  return {
    source: line.ratePaise !== undefined ? ("override" as const) : source,
    stockQtyMilli: primaryStockQuantity(line.qtyMilli, conversion),
    values: {
      ratePaise,
      gstRateBp: line.gstRateBp ?? item.gstRateBp,
      cessRateBp: line.cessRateBp ?? item.cessRateBp,
      rateIsInclusive: line.rateIsInclusive ?? inclusive,
      discountPaise:
        line.discountPaise ??
        defaultInvoiceLineDiscount(
          line.qtyMilli,
          ratePaise,
          kind === "sale" ? item.salesDiscount : null,
          beforeTax,
        ),
    },
  };
}

export interface InvoiceSalePricePolicy {
  wholesaleEnabled: boolean;
  partyPricesEnabled: boolean;
  partyId: string;
  wholesale: { pricePaise: number; priceIncludesTax: boolean; minQtyMilli: number } | null;
  partyPrices: readonly { partyId: string; pricePaise: number; priceIncludesTax: boolean }[];
}
/** POS precedence for non-batched sale lines: party > qualifying wholesale > regular. */
export function selectInvoiceSalePrice(policy: InvoiceSalePricePolicy, primaryQtyMilli: number) {
  if (!Number.isSafeInteger(primaryQtyMilli) || primaryQtyMilli <= 0)
    throw new RangeError("Quantity must be a positive safe integer");
  const partyPrice = policy.partyPricesEnabled
    ? policy.partyPrices.find((row) => row.partyId === policy.partyId)
    : undefined;
  if (partyPrice) return { ...partyPrice, source: "party" as const };
  if (
    policy.wholesaleEnabled &&
    policy.wholesale &&
    primaryQtyMilli >= policy.wholesale.minQtyMilli
  )
    return { ...policy.wholesale, source: "wholesale" as const };
  return undefined;
}
