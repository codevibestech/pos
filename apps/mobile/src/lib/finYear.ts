/**
 * Indian financial year, April to March, as the 4-digit form used in invoice
 * numbers: 1 April 2025 to 31 March 2026 is "2526".
 */
export function finYearOf(date: Date = new Date()): string {
  const year = date.getFullYear();
  const startYear = date.getMonth() >= 3 ? year : year - 1; // month 3 = April
  const start = String(startYear % 100).padStart(2, "0");
  const end = String((startYear + 1) % 100).padStart(2, "0");
  return `${start}${end}`;
}
