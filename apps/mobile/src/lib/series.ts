import { db } from "../db/client";
import { formatInvoiceNumber } from "@pos/domain";
import { finYearOf } from "./finYear";

/**
 * Allocates this device's next invoice number.
 *
 * Each device owns its own series — INV/C1/2526/0001 — so it can number a bill
 * with no network at all. The number printed on the customer's copy is final;
 * it is never provisional and never renumbered at sync.
 *
 * GST Rule 46(b) requires a consecutive serial number, and permits multiple
 * series as long as each one is internally consecutive. One series per counter
 * satisfies that without any coordination between devices.
 */
export function nextInvoiceNumber(counterCode: string, at: Date = new Date()): string {
  const finYear = finYearOf(at);

  let serial = 0;
  db.withTransactionSync(() => {
    db.runSync(
      "INSERT INTO invoice_series (fin_year, next_no) VALUES (?, 1) ON CONFLICT(fin_year) DO NOTHING",
      [finYear],
    );
    const row = db.getFirstSync<{ next_no: number }>(
      "UPDATE invoice_series SET next_no = next_no + 1 WHERE fin_year = ? RETURNING next_no - 1 AS next_no",
      [finYear],
    );
    serial = row?.next_no ?? 1;
  });

  return formatInvoiceNumber(counterCode, finYear, serial);
}
