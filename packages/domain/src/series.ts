/** Calendar year/month are supplied by the platform adapter in its chosen
 * business timezone. No clock or host timezone lookup happens here.
 */
export function financialYearTag(year: number, month: number): string {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError("Expected a calendar year and a month from 1 to 12");
  }
  const startYear = month >= 4 ? year : year - 1;
  return String(startYear % 100).padStart(2, "0") + String((startYear + 1) % 100).padStart(2, "0");
}

/** Formatting only; allocation and persistence stay in the local transaction. */
export function formatInvoiceNumber(counterCode: string, finYear: string, serial: number): string {
  return `INV/${counterCode}/${finYear}/${String(serial).padStart(4, "0")}`;
}

export function formatQuotationNumber(prefix: string, sequence: number, minimumDigits = 4): string {
  return prefix + String(sequence).padStart(Math.max(4, minimumDigits), '0');
}

/** Manual quotations use their own registered-device series, never the invoice or online-order series. */
export function formatDeviceQuotationNumber(counterCode: string, finYear: string, serial: number): string {
  return `QTN/${counterCode}/${finYear}/${String(serial).padStart(4, "0")}`;
}

/** Serial of a number in this device's quotation series for the year, or null when it is not one. */
export function deviceQuotationSerial(number: string, counterCode: string, finYear: string): number | null {
  const prefix = `QTN/${counterCode}/${finYear}/`;
  const digits = number.startsWith(prefix) ? number.slice(prefix.length) : "";
  const serial = /^[0-9]{4,15}$/.test(digits) ? Number(digits) : 0;
  return serial > 0 && formatDeviceQuotationNumber(counterCode, finYear, serial) === number ? serial : null;
}
