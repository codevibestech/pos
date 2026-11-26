import {
  calcInvoice,
  calcLine,
  type InvoiceLine,
  type InvoiceTotals,
  type LineTax,
  type SupplyType,
} from "./gst.ts";
import { BP, QTY_SCALE, applyRate, mulDiv, roundToRupee, sumPaise } from "./money.ts";
import { returnedAmount } from "./transactions.ts";

export type InvoiceDiscount =
  | { timing: "before-tax" | "after-tax"; type: "percentage"; rateBp: number }
  | { timing: "before-tax" | "after-tax"; type: "amount"; amountPaise: number };
export interface InvoiceCharge {
  id: string;
  name: string;
  amountPaise: number;
  gstRateBp: number;
  cessRateBp?: number | undefined;
}
export interface InvoiceChargeAmounts {
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  cessPaise: number;
  totalPaise: number;
}
export interface InvoiceChargeShare extends InvoiceChargeAmounts {
  chargeId: string;
}
export interface InvoiceLinePricing {
  beforeTaxDiscountPaise: number;
  afterTaxDiscountPaise: number;
  additionalCharges: InvoiceChargeShare[];
  roundOffPaise: number;
}
export interface InvoicePricing {
  version: 1;
  invoiceDiscount?: InvoiceDiscount | undefined;
  invoiceDiscountPaise: number;
  additionalCharges: (InvoiceCharge & InvoiceChargeAmounts)[];
  roundOffMode: "none" | "auto" | "manual";
}
export interface PricedLineTax extends LineTax {
  pricing?: InvoiceLinePricing | undefined;
}
export interface PricedInvoiceTotals extends Omit<InvoiceTotals, "lines"> {
  lines: PricedLineTax[];
  pricing?: InvoicePricing | undefined;
}
export interface InvoicePricingOptions {
  roundOff?: boolean | undefined;
  invoiceDiscount?: InvoiceDiscount | undefined;
  additionalCharges?: readonly InvoiceCharge[] | undefined;
  manualRoundOffPaise?: number | undefined;
}
const taxKeys = ["taxablePaise", "cgstPaise", "sgstPaise", "igstPaise", "cessPaise"] as const;
const amountKeys = ["grossPaise", "discountPaise", ...taxKeys] as const;
function nonnegative(value: number, label: string) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(`${label} must be a nonnegative safe integer`);
}
function rate(value: number, label: string) {
  nonnegative(value, label);
  if (value > BP) throw new RangeError(`${label} cannot exceed 100%`);
}

/** Largest remainder allocation. Stable input order breaks ties; totals remain exact. */
export function allocateInvoicePaise(amount: number, weights: readonly number[]): number[] {
  nonnegative(amount, "Allocation");
  weights.forEach((value) => nonnegative(value, "Weight"));
  const total = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
  if (total === 0n) {
    if (amount !== 0) throw new RangeError("A nonzero allocation needs a positive weight");
    return weights.map(() => 0);
  }
  const rows = weights.map((weight, index) => {
    const product = BigInt(amount) * BigInt(weight);
    return { index, value: Number(product / total), remainder: product % total };
  });
  const remaining = amount - sumPaise(rows.map((row) => row.value));
  const ranked = [...rows].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (let i = 0; i < remaining; i++) ranked[i]!.value++;
  return rows.map((row) => row.value);
}
function discountAmount(discount: InvoiceDiscount | undefined, base: number) {
  if (!discount) return 0;
  const amount =
    discount.type === "percentage" ? applyRate(base, discount.rateBp) : discount.amountPaise;
  nonnegative(amount, "Invoice discount");
  if (amount > base) throw new RangeError("Invoice discount exceeds its applicable amount");
  return amount;
}
const chargeTotal = (pricing: InvoiceLinePricing | undefined) =>
  sumPaise(pricing?.additionalCharges.map((row) => row.totalPaise) ?? []);
const netLine = (line: PricedLineTax) =>
  sumPaise([
    line.totalPaise,
    chargeTotal(line.pricing),
    -(line.pricing?.afterTaxDiscountPaise ?? 0),
  ]);

/** Additive invoice pricing. Calling calcInvoice directly retains its legacy behavior. */
export function calcInvoiceWithPricing(
  lines: readonly InvoiceLine[],
  supply: SupplyType,
  opts: InvoicePricingOptions = {},
): PricedInvoiceTotals {
  if (!lines.length) throw new RangeError("An invoice needs at least one line");
  for (const line of lines) {
    if (!Number.isSafeInteger(line.qtyMilli) || line.qtyMilli <= 0)
      throw new RangeError("Quantity must be a positive safe integer");
    nonnegative(line.ratePaise, "Rate");
    rate(line.gstRateBp, "GST rate");
    rate(line.cessRateBp ?? 0, "Cess rate");
    if (line.discountBp !== undefined) rate(line.discountBp, "Line discount rate");
    if (line.discountPaise !== undefined) nonnegative(line.discountPaise, "Line discount");
    if (line.discountPaise !== undefined && line.discountBp !== undefined)
      throw new TypeError("Pass one line discount representation");
    const gross = mulDiv(line.qtyMilli, line.ratePaise, QTY_SCALE);
    const discount = line.discountPaise ?? applyRate(gross, line.discountBp ?? 0);
    if (discount > gross) throw new RangeError("Line discount exceeds line amount");
  }
  const base = calcInvoice(lines, supply, { roundOff: opts.roundOff ?? false });
  if (
    opts.invoiceDiscount === undefined &&
    !opts.additionalCharges?.length &&
    opts.manualRoundOffPaise === undefined
  )
    return base;
  const discount = opts.invoiceDiscount;
  if (discount) {
    if (discount.timing !== "before-tax" && discount.timing !== "after-tax")
      throw new RangeError("Unknown invoice discount timing");
    if (discount.type === "percentage") rate(discount.rateBp, "Invoice discount rate");
    else if (discount.type === "amount") nonnegative(discount.amountPaise, "Invoice discount");
    else throw new RangeError("Unknown invoice discount type");
    if (discount.timing === "before-tax" && base.lines.some((line) => line.discountPaise !== 0))
      throw new RangeError("Before-tax invoice discount requires zero item discounts");
  }
  if (opts.manualRoundOffPaise !== undefined) {
    if (!Number.isSafeInteger(opts.manualRoundOffPaise) || Math.abs(opts.manualRoundOffPaise) > 99)
      throw new RangeError("Manual round off must be between -99 and 99 paise");
    if (opts.roundOff) throw new RangeError("Choose automatic or manual round off");
  }
  const beforeAmount =
    discount?.timing === "before-tax" ? discountAmount(discount, base.taxablePaise) : 0;
  const beforeShares = allocateInvoicePaise(
    beforeAmount,
    base.lines.map((line) => line.taxablePaise),
  );
  const calculated: PricedLineTax[] = base.lines.map((original, index) => {
    const share = beforeShares[index]!;
    const tax =
      share === 0
        ? original
        : calcLine(
            {
              qtyMilli: QTY_SCALE,
              ratePaise: original.taxablePaise - share,
              gstRateBp: lines[index]!.gstRateBp,
              cessRateBp: lines[index]!.cessRateBp ?? 0,
            },
            supply,
          );
    return {
      ...tax,
      grossPaise: original.grossPaise,
      discountPaise: original.discountPaise,
      pricing: {
        beforeTaxDiscountPaise: share,
        afterTaxDiscountPaise: 0,
        additionalCharges: [],
        roundOffPaise: 0,
      },
    };
  });
  let weights = calculated.map((line) => line.totalPaise);
  if (!weights.some(Boolean)) weights = lines.map((line) => line.qtyMilli);
  const chargeIds = new Set<string>();
  const charges = (opts.additionalCharges ?? []).map((charge) => {
    if (!charge.id || chargeIds.has(charge.id)) throw new RangeError("Charge IDs must be unique");
    chargeIds.add(charge.id);
    if (!charge.name.trim()) throw new RangeError("Charge name is required");
    nonnegative(charge.amountPaise, "Charge amount");
    rate(charge.gstRateBp, "Charge GST rate");
    rate(charge.cessRateBp ?? 0, "Charge cess rate");
    const tax = calcLine(
      {
        qtyMilli: QTY_SCALE,
        ratePaise: charge.amountPaise,
        gstRateBp: charge.gstRateBp,
        cessRateBp: charge.cessRateBp ?? 0,
      },
      supply,
    );
    const portions = taxKeys.map((key) => allocateInvoicePaise(tax[key], weights));
    calculated.forEach((line, index) => {
      const amounts = Object.fromEntries(
        taxKeys.map((key, k) => [key, portions[k]![index]!]),
      ) as unknown as Omit<InvoiceChargeAmounts, "totalPaise">;
      line.pricing!.additionalCharges.push({
        chargeId: charge.id,
        ...amounts,
        totalPaise: sumPaise(Object.values(amounts)),
      });
    });
    return {
      ...charge,
      ...Object.fromEntries(taxKeys.map((key) => [key, tax[key]])),
      totalPaise: tax.totalPaise,
    } as InvoiceCharge & InvoiceChargeAmounts;
  });
  const beforeAfterTaxDiscount = calculated.map(netLine);
  const afterAmount =
    discount?.timing === "after-tax"
      ? discountAmount(discount, sumPaise(beforeAfterTaxDiscount))
      : 0;
  const afterShares = allocateInvoicePaise(afterAmount, beforeAfterTaxDiscount);
  calculated.forEach((line, index) => {
    line.pricing!.afterTaxDiscountPaise = afterShares[index]!;
  });
  const subTotalPaise = sumPaise(calculated.map(netLine));
  const roundOffPaise = opts.roundOff
    ? sumPaise([roundToRupee(subTotalPaise), -subTotalPaise])
    : (opts.manualRoundOffPaise ?? 0);
  if (sumPaise([subTotalPaise, roundOffPaise]) < 0)
    throw new RangeError("Round off cannot make invoice total negative");
  let roundingWeights = calculated.map(netLine);
  if (!roundingWeights.some(Boolean)) roundingWeights = lines.map((line) => line.qtyMilli);
  const roundingShares = allocateInvoicePaise(Math.abs(roundOffPaise), roundingWeights);
  calculated.forEach((line, index) => {
    line.pricing!.roundOffPaise =
      roundOffPaise < 0 ? -roundingShares[index]! : roundingShares[index]!;
  });
  const pricing: InvoicePricing = {
    version: 1,
    ...(discount ? { invoiceDiscount: discount } : {}),
    invoiceDiscountPaise: sumPaise([beforeAmount, afterAmount]),
    additionalCharges: charges,
    roundOffMode: opts.roundOff
      ? "auto"
      : opts.manualRoundOffPaise !== undefined
        ? "manual"
        : "none",
  };
  return { lines: calculated, ...summarizeInvoicePricing(calculated, pricing).totals, pricing };
}

/** Use stored allocations on returns; never recompute old prices or current tax rates. */
export function prorateInvoiceLine(
  original: PricedLineTax & { qtyMilli: number },
  previous: readonly (PricedLineTax & { qtyMilli: number })[],
  qtyMilli: number,
): PricedLineTax {
  const priorQty = sumPaise(previous.map((line) => line.qtyMilli));
  const remainingQty = sumPaise([original.qtyMilli, -priorQty]);
  const take = (amount: number, priorAmounts: readonly number[]) =>
    returnedAmount(
      sumPaise([amount, ...priorAmounts.map((value) => -value)]),
      remainingQty,
      0,
      qtyMilli,
    );
  const amounts = Object.fromEntries(
    amountKeys.map((key) => [
      key,
      take(
        original[key],
        previous.map((line) => line[key]),
      ),
    ]),
  ) as unknown as Omit<LineTax, "totalPaise">;
  const line: PricedLineTax = {
    ...amounts,
    totalPaise: sumPaise(taxKeys.map((key) => amounts[key])),
  };
  if (!original.pricing) return line;
  const source = original.pricing;
  const previousPricing = previous.map((row) => row.pricing);
  const additionalCharges = source.additionalCharges.map((charge) => {
    const parts = Object.fromEntries(
      taxKeys.map((key) => [
        key,
        take(
          charge[key],
          previousPricing.map(
            (pricing) =>
              pricing?.additionalCharges.find((row) => row.chargeId === charge.chargeId)?.[key] ??
              0,
          ),
        ),
      ]),
    ) as unknown as Omit<InvoiceChargeAmounts, "totalPaise">;
    return { chargeId: charge.chargeId, ...parts, totalPaise: sumPaise(Object.values(parts)) };
  });
  const gross = sumPaise([
    line.totalPaise,
    ...additionalCharges.map((charge) => charge.totalPaise),
  ]);
  const remainingGross = sumPaise([
    original.totalPaise,
    chargeTotal(source),
    ...previous.map((row) => -sumPaise([row.totalPaise, chargeTotal(row.pricing)])),
  ]);
  const remainingDiscount = sumPaise([
    source.afterTaxDiscountPaise,
    ...previousPricing.map((row) => -(row?.afterTaxDiscountPaise ?? 0)),
  ]);
  const afterTaxDiscountPaise =
    remainingGross === 0 || gross === 0
      ? 0
      : returnedAmount(remainingDiscount, remainingGross, 0, gross);
  const remainingNet = sumPaise([remainingGross, -remainingDiscount]);
  const net = sumPaise([gross, -afterTaxDiscountPaise]);
  const remainingRoundOff = sumPaise([
    source.roundOffPaise,
    ...previousPricing.map((row) => -(row?.roundOffPaise ?? 0)),
  ]);
  const roundOffPaise =
    remainingNet === 0
      ? returnedAmount(remainingRoundOff, remainingQty, 0, qtyMilli)
      : net === 0
        ? 0
        : returnedAmount(remainingRoundOff, remainingNet, 0, net);
  line.pricing = {
    beforeTaxDiscountPaise: take(
      source.beforeTaxDiscountPaise,
      previousPricing.map((row) => row?.beforeTaxDiscountPaise ?? 0),
    ),
    afterTaxDiscountPaise,
    additionalCharges,
    roundOffPaise,
  };
  return line;
}

/** Rebuild document totals from immutable item/charge shares, including partial returns. */
export function summarizeInvoicePricing(
  lines: readonly PricedLineTax[],
  source: InvoicePricing,
): { totals: Omit<InvoiceTotals, "lines">; pricing: InvoicePricing } {
  const additionalCharges = source.additionalCharges.map((charge) => {
    const amounts = Object.fromEntries(
      taxKeys.map((key) => [
        key,
        sumPaise(
          lines.map(
            (line) =>
              line.pricing?.additionalCharges.find((row) => row.chargeId === charge.id)?.[key] ?? 0,
          ),
        ),
      ]),
    ) as unknown as Omit<InvoiceChargeAmounts, "totalPaise">;
    return {
      ...charge,
      ...amounts,
      amountPaise: amounts.taxablePaise,
      totalPaise: sumPaise(Object.values(amounts)),
    };
  });
  const sums = Object.fromEntries(
    taxKeys.map((key) => [
      key,
      sumPaise([
        ...lines.map((line) => line[key]),
        ...additionalCharges.map((charge) => charge[key]),
      ]),
    ]),
  ) as unknown as Omit<InvoiceChargeAmounts, "totalPaise">;
  const subTotalPaise = sumPaise(lines.map(netLine));
  const roundOffPaise = sumPaise(lines.map((line) => line.pricing?.roundOffPaise ?? 0));
  const discountKey =
    source.invoiceDiscount?.timing === "before-tax"
      ? "beforeTaxDiscountPaise"
      : "afterTaxDiscountPaise";
  return {
    totals: {
      ...sums,
      subTotalPaise,
      roundOffPaise,
      totalPaise: sumPaise([subTotalPaise, roundOffPaise]),
    },
    pricing: {
      ...source,
      invoiceDiscountPaise: sumPaise(lines.map((line) => line.pricing?.[discountKey] ?? 0)),
      additionalCharges,
    },
  };
}
