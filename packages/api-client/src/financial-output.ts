import { financialOutputSchema, type FinancialOutput, resolveInvoiceTerms } from "@pos/contracts";
import { formatINR, formatQty, sumPaise } from "@pos/domain";
const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!,
  );
/** Offline-only output: every displayed financial/display value comes from the selected snapshot. */
export function renderFinancialOutput(input: FinancialOutput) {
  const output = financialOutputSchema.parse(input),
    doc = output.transaction,
    issued = output.issued;
  const title =
    doc.kind === "sale"
      ? "Sales Invoice"
      : doc.kind === "sales-return"
        ? "Credit Note"
        : doc.kind === "payment-in"
          ? "Payment In"
          : doc.kind;
  const terms = issued
    ? resolveInvoiceTerms(
        issued.invoiceSettings.values,
        doc.kind === "sales-return" ? "credit-note" : "sales-invoice",
      )
    : "";
  const bank = issued?.bankAccounts.find((row) => row.id === issued.invoiceSettings.bankAccountId);
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escape(title + " " + doc.number)}</title><style>@page{size:A4;margin:14mm}body{font:12px Arial,sans-serif;color:#17212e}h1{font-size:20px}table{width:100%;border-collapse:collapse;margin:16px 0}th,td{border:1px solid #bbb;padding:7px;text-align:left}td:last-child{text-align:right}.note{white-space:pre-wrap}.status{padding:8px;border:1px solid #999}tr{break-inside:avoid}</style></head><body>
 <h1>${escape(title)} ${escape(doc.number)}</h1><p class="status">${escape(output.cancelled ? "CANCELLED · " : "")}${escape(output.state)}</p>
 ${issued ? `<h2>${escape(issued.business.name)}</h2><p class="note">${escape(issued.business.billingAddress)}<br>${escape(issued.business.gstin ? "GSTIN: " + issued.business.gstin : "")}</p>` : "<p>Historical business display settings were not captured for this document.</p>"}
 <p>Date: ${escape(doc.date)}${doc.dueDate ? " · Due: " + escape(doc.dueDate) : ""}</p><h3>Bill to: ${escape(doc.partyNameSnapshot)}</h3><p class="note">${escape(doc.partyAddressSnapshot)}<br>${escape(doc.partyGstinSnapshot ? "GSTIN: " + doc.partyGstinSnapshot : "")}</p>
 ${doc.shippingAddressSnapshot ? `<p class="note">Ship to: ${escape(doc.shippingAddressSnapshot.name)}<br>${escape([doc.shippingAddressSnapshot.address, doc.shippingAddressSnapshot.city, doc.shippingAddressSnapshot.pincode].filter(Boolean).join(", "))}</p>` : ""}
 <table><thead><tr><th>Item</th><th>HSN</th><th>Quantity</th><th>Rate</th><th>Total</th></tr></thead><tbody>${doc.lines.map((line) => `<tr><td>${escape(line.nameSnapshot)}${line.batchSnapshots?.map((row) => `<br>Batch: ${escape(row.number)}`).join("") ?? ""}${line.serialNumbersSnapshot?.map((row) => `<br>Serial: ${escape(row.number)}`).join("") ?? ""}</td><td>${escape(line.hsnSnapshot)}</td><td>${escape(formatQty(line.qtyMilli) + " " + line.unitSnapshot)}</td><td>${escape(formatINR(line.ratePaise))}</td><td>${escape(formatINR(line.totalPaise))}</td></tr>`).join("")}</tbody></table>
 <p>Taxable: ${escape(formatINR(doc.totals.taxablePaise))} · CGST: ${escape(formatINR(doc.totals.cgstPaise))} · SGST: ${escape(formatINR(doc.totals.sgstPaise))} · IGST: ${escape(formatINR(doc.totals.igstPaise))} · Cess: ${escape(formatINR(doc.totals.cessPaise))}</p>
 ${doc.pricing?.invoiceDiscount ? `<p>Invoice discount: ${escape(formatINR(doc.pricing.invoiceDiscountPaise))}</p>` : ""}${doc.pricing?.additionalCharges.map((row) => `<p>${escape(row.name)}: ${escape(formatINR(row.totalPaise))}</p>`).join("") ?? ""}
 <p>Round off: ${escape(formatINR(doc.totals.roundOffPaise))}</p><h2>Total: ${escape(formatINR(doc.totals.totalPaise))}</h2><p>Initial payments: ${escape(formatINR(sumPaise(doc.payments.map((row) => row.amountPaise))))}</p>
 <p class="note">${escape(doc.note)}</p><p class="note">${escape(terms)}</p>${bank ? `<p>Bank: ${escape(bank.name)} · ${escape(bank.details?.accountNumber)} · IFSC: ${escape(bank.details?.ifsc)}</p>` : ""}
 <p>This copy uses the selected issued version. Settlement and synchronization may change after issuance.</p></body></html>`;
}
