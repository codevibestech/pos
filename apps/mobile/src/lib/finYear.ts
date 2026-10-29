/**
 * Indian financial year, April to March, as the 4-digit form used in invoice
 * numbers: 1 April 2025 to 31 March 2026 is "2526".
 */
import { financialYearTag } from "@pos/domain";

/** Platform clock/calendar adapter; the financial-year calculation is shared. */
export function finYearOf(date: Date = new Date()): string {
  return financialYearTag(date.getFullYear(), date.getMonth() + 1);
}
