import { calcLine, type InvoiceLine, type SupplyType } from './gst.ts';
import { BP, QTY_SCALE } from './money.ts';

/** Resolve a quoted line amount to an exact whole-paise unit rate. */
export function invoiceRateForLineTotal(line: InvoiceLine, supply: SupplyType, totalPaise: number): number | null {
  const nonnegative = (value: number) => Number.isSafeInteger(value) && value >= 0;
  const rates = [line.gstRateBp, line.cessRateBp ?? 0, line.discountBp ?? 0];
  if (!Number.isSafeInteger(line.qtyMilli) || line.qtyMilli <= 0 || !nonnegative(totalPaise)
    || !nonnegative(line.discountPaise ?? 0) || rates.some(rate => !nonnegative(rate) || rate > BP)
    || (line.discountBp !== undefined && line.discountPaise !== undefined)) return null;

  // Stay within the supported gross amount even for quantities above one unit.
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  const maxForQuantity = max * BigInt(QTY_SCALE) / BigInt(line.qtyMilli);
  let high = Number(maxForQuantity < max ? maxForQuantity : max);
  let low = 0;
  const calculate = (ratePaise: number) => calcLine({ ...line, ratePaise }, supply);
  const matches = (result: ReturnType<typeof calculate>) =>
    result.totalPaise === totalPaise && result.discountPaise <= result.grossPaise;

  if (nonnegative(line.ratePaise) && line.ratePaise <= high && matches(calculate(line.ratePaise))) {
    return line.ratePaise;
  }
  while (low <= high) {
    const rate = low + Math.floor((high - low) / 2);
    const result = calculate(rate);
    if (matches(result)) return rate;
    if (result.discountPaise > result.grossPaise || result.totalPaise < totalPaise) low = rate + 1;
    else high = rate - 1;
  }
  return null;
}
