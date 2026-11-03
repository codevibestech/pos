import { test } from "node:test";
import assert from "node:assert/strict";
import { bankAccountSelectionIssue, bankDetailsFormSchema, bankDetailsSchema, bankOpeningInputSchema, createBankAccountSchema, ifscSchema, patchBankAccountSchema, upiIdSchema } from "./bank-accounts.ts";
import { defaultInvoiceSettingsValues, mergeInvoiceSettings, patchInvoiceSettingsSchema } from "./invoice-settings.ts";

const id = "019a3f35-622e-7d72-bc65-716e54ed16f6";
const details = { accountNumber: "00001234", accountHolderName: "  Test & Sons  ", ifsc: " test0000001 ", bankName: "Test Bank", branchName: "Test branch" };
test("bank validation preserves account digits and normalizes identifiers without verifying ownership", () => {
  const input = createBankAccountSchema.parse({ id: id.toUpperCase(), mutationId: id.toUpperCase(), name: " Test account ", details, upiId: " Test@upi " });
  assert.equal(input.id, id); assert.equal(input.mutationId, id);
  assert.equal(input.name, "Test account"); assert.equal(input.details?.accountNumber, "00001234");
  assert.equal(input.details?.ifsc, "TEST0000001"); assert.equal(input.upiId, "Test@upi");
  assert.equal(ifscSchema.safeParse("HDFC0000123").success, true);
  for (const value of ["HDFC1000123", "12340000123", "HDFC000123", "HDFC00001234"]) assert.equal(ifscSchema.safeParse(value).success, false);
  assert.equal(bankDetailsFormSchema.safeParse({ ...details, confirmAccountNumber: "00001235" }).success, false);
  assert.equal(bankDetailsFormSchema.safeParse({ ...details, confirmAccountNumber: "00001234" }).success, true);
  assert.equal(bankDetailsSchema.safeParse({ ...details, confirmAccountNumber: "00001234" }).success, false);
  for (const value of ["x@upi&pa=attacker@upi", "upi://pay?pa=x@upi", "x@upi\nscript", "x@@upi"]) assert.equal(upiIdSchema.safeParse(value).success, false);
});
test("opening entries enforce exact signed paise and real calendar dates", () => {
  for (const amountPaise of [0, -1, 1, Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER]) {
    assert.equal(bankOpeningInputSchema.parse({ id, amountPaise, asOfDate: "2024-02-29" }).amountPaise, amountPaise);
  }
  for (const amountPaise of [0.1, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1]) assert.equal(bankOpeningInputSchema.safeParse({ id, amountPaise, asOfDate: "2024-02-29" }).success, false);
  for (const asOfDate of ["2023-02-29", "2026-04-31", "0000-01-01", "2026-01-01T00:00:00Z", "2026-1-1"]) assert.equal(bankOpeningInputSchema.safeParse({ id, amountPaise: 0, asOfDate }).success, false);
});
test("bank patches reject unknown, empty, oversized and partial bank details", () => {
  for (const changes of [{}, { balancePaise: 1 }, { openingEntry: { amountPaise: 2 } }, { name: " " }, { name: "a".repeat(41) }, { details: { ifsc: "TEST0000001" } }]) {
    assert.equal(patchBankAccountSchema.safeParse({ mutationId: id, baseVersion: 1, changes }).success, false);
  }
  assert.deepEqual(patchBankAccountSchema.parse({ mutationId: id, baseVersion: 1, changes: { details: null, upiId: null } }).changes, { details: null, upiId: null });
});
test("independent bank and QR eligibility and selector-only settings merge", () => {
  assert.equal(bankAccountSelectionIssue({ archivedAt: null, details: null, upiId: "x@upi" }, "qr"), null);
  assert.ok(bankAccountSelectionIssue({ archivedAt: null, details: null, upiId: "x@upi" }, "bank"));
  assert.ok(bankAccountSelectionIssue({ archivedAt: "2026-01-01T00:00:00Z", details: null, upiId: "x@upi" }, "qr"));
  const current = defaultInvoiceSettingsValues();
  const patch = patchInvoiceSettingsSchema.parse({ mutationId: id, baseVersion: 0, changes: { bankAccountId: id.toUpperCase(), paymentQrBankAccountId: null } });
  assert.equal(patch.changes.bankAccountId, id);
  assert.deepEqual(mergeInvoiceSettings(current, patch.changes), current);
});
