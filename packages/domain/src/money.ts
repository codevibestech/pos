/**
 * Money and quantity primitives.
 *
 * Two rules, and everything else follows:
 *   1. Money is an integer number of paise. Never a float, never a string.
 *   2. Quantities are integers scaled by 1000, so 1.5 kg is 1500.
 *
 * Floating point cannot represent 0.1 exactly. One float multiply in a tax
 * calculation is how the phone prints Rs. 1,180.99 and the counter PC prints
 * Rs. 1,181.00 for the same bill.
 */

/** Basis-points denominator. 18% is 1800 bp; 0.25% is 25 bp. */
export const BP = 10_000;

/** Quantities carry 3 decimal places. 1.5 kg is 1500. */
export const QTY_SCALE = 1_000;

/** 1 rupee = 100 paise. */
export const RUPEE = 100;

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/** Exact sum of integer paise, rejecting unsafe inputs and results. */
export function sumPaise(values: Iterable<number>): number {
  let total = 0n;
  for (const value of values) {
    if (!Number.isSafeInteger(value)) throw new TypeError("sumPaise: expected safe integer paise");
    total += BigInt(value);
  }
  if (total > MAX_SAFE || total < -MAX_SAFE)
    throw new RangeError("sumPaise: result exceeds safe integer range");
  return Number(total);
}

/**
 * (a * b) / d in exact integer arithmetic, rounded half away from zero.
 *
 * Every money calculation goes through here. The intermediate product is
 * computed in BigInt, so `qty * rate` cannot silently lose precision the way
 * it would once it passed 2^53 as a double.
 */
export function mulDiv(a: number, b: number, d: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(b) || !Number.isInteger(d)) {
    throw new TypeError("mulDiv: all arguments must be integers");
  }
  if (d === 0) throw new RangeError("mulDiv: division by zero");

  const product = BigInt(a) * BigInt(b);
  const divisor = BigInt(d);
  const negative = product < 0n !== divisor < 0n;

  const p = product < 0n ? -product : product;
  const v = divisor < 0n ? -divisor : divisor;

  const quotient = p / v;
  const remainder = p % v;
  const magnitude = remainder * 2n >= v ? quotient + 1n : quotient;
  const result = negative ? -magnitude : magnitude;

  if (result > MAX_SAFE || result < -MAX_SAFE) {
    throw new RangeError("mulDiv: result exceeds safe integer range");
  }
  return Number(result);
}

/** Apply a basis-point rate to an amount. `applyRate(10000, 1800)` is 18% of Rs. 100. */
export function applyRate(amountPaise: number, rateBp: number): number {
  return mulDiv(amountPaise, rateBp, BP);
}

/**
 * Round to the nearest rupee, half away from zero.
 * Section 170 of the CGST Act rounds the invoice total to the nearest rupee.
 */
export function roundToRupee(paise: number): number {
  const sign = paise < 0 ? -1 : 1;
  const abs = Math.abs(paise);
  const remainder = abs % RUPEE;
  const floor = abs - remainder;
  return sign * (remainder * 2 >= RUPEE ? floor + RUPEE : floor);
}

/**
 * Split a tax amount into two halves that add back to exactly the original.
 * With an odd number of paise the second half takes the extra one, so
 * CGST + SGST always equals the GST charged. No paise is ever invented or lost.
 */
export function splitHalf(paise: number): [number, number] {
  const half = Math.trunc(paise / 2);
  return [half, paise - half];
}

const inr = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** Display only. Never feed the result of this back into a calculation. */
export function formatINR(paise: number): string {
  return inr.format(paise / RUPEE);
}

/** Display only. 1500 renders as "1.5". */
export function formatQty(qtyMilli: number): string {
  return (qtyMilli / QTY_SCALE).toString();
}

/** Convert selling quantity to primary-unit thousandths without losing stock. */
export function primaryStockQuantity(qtyMilli: number, primaryQtyPerUnitMilli: number): number {
  if (
    !Number.isSafeInteger(qtyMilli) ||
    qtyMilli <= 0 ||
    !Number.isSafeInteger(primaryQtyPerUnitMilli) ||
    primaryQtyPerUnitMilli <= 0
  )
    throw new RangeError("Quantity and conversion must be positive safe integers");
  const product = BigInt(qtyMilli) * BigInt(primaryQtyPerUnitMilli);
  if (product % BigInt(QTY_SCALE) !== 0n)
    throw new RangeError("Conversion requires more than three primary-unit decimal places");
  const result = product / BigInt(QTY_SCALE);
  if (result > MAX_SAFE) throw new RangeError("Converted stock exceeds the supported quantity");
  return Number(result);
}
