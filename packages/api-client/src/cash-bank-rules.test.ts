import test from "node:test";
import assert from "node:assert/strict";
import * as C from "@pos/contracts";
import { cashBankEntryProblem, readCashBankStatement, readCashBankSummary, type CashBankSources } from "./cash-bank-rules.ts";

const id = (n: number) => "01900000-0000-7000-8000-" + String(n).padStart(12, "0");
const bank = id(1);
const entry = (n: number, value: Partial<C.CashBankEntry>): C.CashBankEntry => ({
  id: id(n), kind: "add", account: C.CASH_IN_HAND, toAccount: null, amountPaise: 100, date: "2026-04-05", remarks: "",
  createdAt: "2026-04-05T00:00:00.000Z", createdByUserId: id(99), ...value,
});
const payment = (n: number, kind: C.PostedTransaction["kind"], date: string, payments: C.PostedTransaction["payments"]) =>
  ({ id: id(n), kind, number: "INV/C1/2627/000" + n, date, partyNameSnapshot: "Buyer", payments });
const sources: CashBankSources = {
  banks: [{ id: bank, name: "Shop bank", archivedAt: null, openingEntry: { id: id(2), amountPaise: 50_000, asOfDate: "2026-04-01",
    businessId: id(98), bankAccountId: bank, createdAt: "2026-04-01T00:00:00.000Z", createdByUserId: id(99) } }],
  transactions: [
    payment(10, "sale", "2026-04-02", [{ amountPaise: 1180, mode: "cash", bankAccountId: null }, { amountPaise: 1000, mode: "upi", bankAccountId: bank }]),
    payment(11, "payment-out", "2026-04-03", [{ amountPaise: 300, mode: "bank", bankAccountId: bank }]),
    payment(12, "sales-return", "2026-04-03", []),
  ],
  cancellations: new Map([[id(10), { id: id(20), date: "2026-04-04" }]]),
  entries: [
    entry(30, { kind: "cash-opening", amountPaise: 2000, date: "2026-04-01" }),
    entry(31, { kind: "opening-correction", account: bank, amountPaise: -5000, date: "2026-04-01" }),
    entry(32, { kind: "transfer", account: C.CASH_IN_HAND, toAccount: bank, amountPaise: 500 }),
    entry(33, { kind: "reduce", amountPaise: 80, remarks: "Tea" }),
  ],
};

test("bank statement: opening, correction, payments, cancellation reversal and transfer with running balance", () => {
  const statement = readCashBankStatement(sources, { account: bank });
  assert.deepEqual(statement.rows.map((row) => [row.type, row.receivedPaise, row.paidPaise, row.balancePaise]), [
    ["opening", 50_000, 0, 50_000], ["opening-correction", 0, 5000, 45_000], ["sale", 1000, 0, 46_000],
    ["payment-out", 0, 300, 45_700], ["cancelled", 0, 1000, 44_700], ["transfer-in", 500, 0, 45_200],
  ]);
  assert.equal(statement.rows[2]!.mode, "upi");
  const later = readCashBankStatement(sources, { account: bank, from: "2026-04-04" });
  assert.deepEqual([later.openingBalancePaise, later.rows.length, later.closingBalancePaise], [45_700, 2, 45_200]);
});

test("summary balances every account, cash first, and the total is their sum", () => {
  const summary = readCashBankSummary(sources);
  // Cash: 2000 opening + 1180 sale − 1180 reversal − 500 transfer − 80 reduce.
  assert.deepEqual(summary.accounts.map((row) => [row.name, row.balancePaise, row.openingDate]), [["Cash in hand", 1420, "2026-04-01"], ["Shop bank", 45_200, "2026-04-01"]]);
  assert.equal(summary.totalPaise, 46_620);
});

test("new entries: no future date, active accounts, one cash opening, corrections on the opening date", () => {
  const today = "2026-04-10";
  const check = (value: Partial<C.CashBankEntry>) => cashBankEntryProblem(entry(50, value), sources, today)?.message ?? null;
  assert.equal(check({}), null);
  assert.match(check({ date: "2026-04-11" })!, /earlier date/);
  assert.match(check({ account: id(77) })!, /active bank account/);
  assert.match(check({ kind: "cash-opening" })!, /already has an opening/);
  assert.match(check({ kind: "opening-correction", account: bank, amountPaise: 1, date: "2026-04-02" })!, /2026-04-01/);
  assert.equal(check({ kind: "opening-correction", account: bank, amountPaise: 1, date: "2026-04-01" }), null);
  assert.match(cashBankEntryProblem(entry(50, { kind: "opening-correction" }), { ...sources, entries: [] }, today)!.message, /no opening/);
  assert.equal(C.createCashBankEntrySchema.safeParse({ id: id(1), mutationId: id(2), kind: "transfer", account: "cash", toAccount: "cash", amountPaise: 1, date: today }).success, false);
});
