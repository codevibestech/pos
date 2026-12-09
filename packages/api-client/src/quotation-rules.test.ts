import assert from "node:assert/strict";
import { test } from "node:test";
import { quotationChangeProblem, quotationFinancialYear, quotationInvoiceProblem, quotationNumberProblem } from "./quotation-rules.ts";

const open = { status: "open" as const, version: 2, number: "QTN/C1/2627/0001", date: "2026-12-09" };

test("quotation numbers must be this device's series for the draft's financial year", () => {
  assert.equal(quotationFinancialYear("2027-03-31"), "2627");
  assert.equal(quotationFinancialYear("2027-04-01"), "2728");
  assert.equal(quotationNumberProblem("QTN/C1/2627/0001", "C1", "2026-12-09"), null);
  assert.equal(quotationNumberProblem("QTN/C2/2627/0001", "C1", "2026-12-09")?.kind, "invalid");
  assert.equal(quotationNumberProblem("QTN/C1/2728/0001", "C1", "2026-12-09")?.kind, "invalid");
});

test("only an open quotation at the read version can change, within its financial year", () => {
  assert.equal(quotationChangeProblem(open, 2, "update", "2027-03-31"), null);
  assert.equal(quotationChangeProblem(open, 1, "cancel")?.kind, "conflict");
  assert.equal(quotationChangeProblem(open, 2, "update", "2027-04-01")?.kind, "invalid");
  assert.equal(quotationChangeProblem({ ...open, status: "converted" }, 2, "update")?.kind, "conflict");
  assert.equal(quotationChangeProblem({ ...open, status: "cancelled" }, 2, "convert")?.kind, "conflict");
});

test("conversion links one live Sales Invoice for the same party", () => {
  const quote = { id: "q1", partyId: "p1" };
  const sale = { kind: "sale", partyId: "p1", cancelled: false, linkedQuotationId: null };
  assert.equal(quotationInvoiceProblem(sale, quote), null);
  assert.equal(quotationInvoiceProblem({ ...sale, linkedQuotationId: "q1" }, quote), null);
  assert.equal(quotationInvoiceProblem(null, quote)?.kind, "conflict");
  assert.equal(quotationInvoiceProblem({ ...sale, kind: "payment-in" }, quote)?.kind, "conflict");
  assert.equal(quotationInvoiceProblem({ ...sale, cancelled: true }, quote)?.kind, "conflict");
  assert.equal(quotationInvoiceProblem({ ...sale, partyId: "p2" }, quote)?.kind, "invalid");
  assert.equal(quotationInvoiceProblem({ ...sale, linkedQuotationId: "q2" }, quote)?.kind, "conflict");
});
