import type { Quotation } from "@pos/contracts";
import { deviceQuotationSerial, financialYearTag } from "@pos/domain";

/**
 * Manual-quotation rules (DWP-039) shared by the API service and the desktop offline
 * planner, so a quotation saved offline is accepted or refused on upload for the same reason.
 */
export type QuotationRuleProblem = { kind: "invalid" | "conflict"; message: string };
type Current = Pick<Quotation, "status" | "version" | "number" | "date">;

/** Four-digit financial-year tag (2627) for a YYYY-MM-DD India date. */
export function quotationFinancialYear(date: string) {
  return financialYearTag(Number(date.slice(0, 4)), Number(date.slice(5, 7)));
}

/** A supplied number must be the number of this device's series for the draft's year. */
export function quotationNumberProblem(number: string, counterCode: string, date: string): QuotationRuleProblem | null {
  return deviceQuotationSerial(number, counterCode, quotationFinancialYear(date)) === null
    ? { kind: "invalid", message: "Use this device's quotation series for the quotation's financial year." }
    : null;
}

/** Edit, cancel or convert: only an open quotation at the version the client last read. */
export function quotationChangeProblem(
  current: Current,
  baseVersion: number,
  action: "update" | "cancel" | "convert",
  nextDate?: string,
): QuotationRuleProblem | null {
  if (current.status === "converted")
    return { kind: "conflict", message: "This quotation was converted to an invoice and can no longer change." };
  if (current.status === "cancelled")
    return { kind: "conflict", message: "This quotation was cancelled and can no longer change." };
  if (current.version !== baseVersion)
    return { kind: "conflict", message: `Reload the quotation before ${action === "update" ? "editing" : action === "cancel" ? "cancelling" : "converting"} it. Current version is ${current.version}.` };
  // The number carries its financial year, so the date cannot move to another year.
  if (nextDate && quotationFinancialYear(nextDate) !== quotationFinancialYear(current.date))
    return { kind: "invalid", message: `Keep the quotation date in the same financial year as ${current.number}.` };
  return null;
}

/** The invoice a quotation converts to: a live Sales Invoice for the same party. */
export function quotationInvoiceProblem(
  invoice: { kind: string; partyId: string; cancelled: boolean; linkedQuotationId: string | null } | null,
  quotation: { id: string; partyId: string },
): QuotationRuleProblem | null {
  if (!invoice || invoice.kind !== "sale") return { kind: "conflict", message: "Choose a saved Sales Invoice to link." };
  if (invoice.cancelled) return { kind: "conflict", message: "This invoice was cancelled. Issue a new invoice to convert the quotation." };
  if (invoice.partyId !== quotation.partyId) return { kind: "invalid", message: "The invoice must be for the quotation's party." };
  if (invoice.linkedQuotationId && invoice.linkedQuotationId !== quotation.id)
    return { kind: "conflict", message: "This invoice is already linked to another quotation." };
  return null;
}
