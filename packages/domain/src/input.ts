/** Parse decimal display input using string/BigInt arithmetic. No float scaling.
 * Returns null for malformed input or values outside the safe-integer range.
 * Extra decimal places round half away from zero, matching domain rounding.
 */
export function parseScaledDecimal(input: string, decimalPlaces: number): number | null {
  if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 9) {
    throw new RangeError("decimalPlaces must be an integer from 0 to 9");
  }
  const text = input.trim();
  if (text.length > 80) return null;
  const match = /^([+-]?)([0-9]*)(?:\.([0-9]*))?$/.exec(text);
  if (!match || !(match[2] || match[3])) return null;
  const fraction = match[3] ?? "";
  let magnitude = BigInt((match[2] || "0") + fraction.padEnd(decimalPlaces, "0").slice(0, decimalPlaces));
  if (Number(fraction[decimalPlaces] ?? "0") >= 5) magnitude += 1n;
  const value = match[1] === "-" ? -magnitude : magnitude;
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return value > max || value < -max ? null : Number(value);
}
