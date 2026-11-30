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

/** Editable financial inputs that must never silently round user-entered precision. */
export function parseExactScaledDecimal(input: string, decimalPlaces: number): number | null {
  const value = parseScaledDecimal(input, decimalPlaces);
  const fraction = input.trim().split('.')[1] ?? '';
  return fraction.length > decimalPlaces ? null : value;
}

/** Exact editable text for a scaled integer, including the safe-integer boundary. */
export function formatScaledInteger(value: number, decimalPlaces: number): string {
  if (!Number.isSafeInteger(value)) throw new RangeError('value must be a safe integer');
  if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 9) throw new RangeError('decimalPlaces must be an integer from 0 to 9');
  const magnitude = BigInt(value) < 0n ? -BigInt(value) : BigInt(value);
  const digits = magnitude.toString().padStart(decimalPlaces + 1, '0');
  return `${value < 0 ? '-' : ''}${decimalPlaces ? `${digits.slice(0, -decimalPlaces)}.${digits.slice(-decimalPlaces)}` : digits}`;
}
