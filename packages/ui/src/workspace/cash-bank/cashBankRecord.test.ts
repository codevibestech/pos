import { test } from "node:test";
import assert from "node:assert/strict";
import { createBankAccountSchema, createCashBankEntrySchema } from "@pos/contracts";
import { bankAccountRequest, cashBankCsv, cashBankMovementEntry, signedPaise } from "./cashBankRecord.ts";

const ids = { id: "01900000-0000-7000-8000-000000000001", mutationId: "01900000-0000-7000-8000-000000000002" };

test("drafts become valid entry and bank requests with exact signed paise", () => {
  assert.deepEqual([signedPaise("-1500.5"), signedPaise("12"), signedPaise("1.234"), signedPaise("abc")], [-150050, 1200, null, null]);
  const entry = cashBankMovementEntry({ kind: "transfer", sourceId: "cash", destinationId: ids.id, amount: "10.05", date: "2026-12-01", remarks: " Deposit " }, ids);
  assert.deepEqual([entry.amountPaise, entry.toAccount, entry.remarks], [1005, ids.id, "Deposit"]);
  createCashBankEntrySchema.parse(entry);
  assert.equal(cashBankMovementEntry({ kind: "add", sourceId: "cash", destinationId: "", amount: "1", date: "2026-12-01", remarks: "" }, ids).toAccount, null);
  const bank = bankAccountRequest({ name: "Shop", openingBalance: "-20", asOfDate: "2026-04-01", addBankDetails: false, number: "1", confirmNumber: "1", holder: "", ifsc: "", bank: "", branch: "", upi: "x@y" },
    { ...ids, openingId: "01900000-0000-7000-8000-000000000003" });
  assert.deepEqual([bank.details, bank.upiId, bank.openingEntry?.amountPaise], [null, null, -2000]);
  createBankAccountSchema.parse(bank);
});

test("statement CSV neutralises formula cells and shows the opening balance", () => {
  const csv = cashBankCsv("cash", { from: "2026-12-01", to: "2026-12-31", openingBalancePaise: 500, paidPaise: 0, receivedPaise: 100, closingBalancePaise: 600,
    rows: [{ id: "a", sourceId: "a", type: "add", date: "2026-12-02", number: null, partyName: null, mode: null, receivedPaise: 100, paidPaise: 0, balancePaise: 600, remarks: "=SUM(A1)" }] });
  assert.match(csv, /"Cash in hand"/);
  assert.match(csv, /"Opening balance","","","","","","5.00"/);
  assert.match(csv, /"'=SUM\(A1\)"/);
});
