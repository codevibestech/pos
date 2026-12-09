import test from "node:test";
import assert from "node:assert/strict";
import { cashAccountEffect } from "./cash-bank.ts";
import { sumPaise } from "./money.ts";

test("cash transfer conserves the combined balance with exact paise", () => {
  const entry = {
    kind: "transfer",
    sourceId: "cash",
    destinationId: "bank",
    amountPaise: 10001,
  } as const;
  assert.equal(cashAccountEffect(entry, "cash"), -10001);
  assert.equal(cashAccountEffect(entry, "bank"), 10001);
  assert.equal(cashAccountEffect(entry, "other"), 0);
  assert.equal(sumPaise(["cash", "bank"].map((id) => cashAccountEffect(entry, id))), 0);
});
test("adjustments preserve sign, and invalid or ambiguous transfers reject", () => {
  const entry = { kind: "add", sourceId: "cash", destinationId: "", amountPaise: 5 } as const;
  assert.equal(cashAccountEffect(entry, "cash"), 5);
  assert.equal(cashAccountEffect({ ...entry, kind: "reduce" }, "cash"), -5);
  assert.throws(() => cashAccountEffect({ ...entry, amountPaise: 1.1 }, "cash"));
  assert.throws(() =>
    cashAccountEffect({ ...entry, kind: "transfer", destinationId: "cash" }, "cash"),
  );
});

test("statements order openings first, carry earlier facts into the opening balance and keep running totals", async () => {
  const { cashBankBalances, cashBankStatement } = await import("./cash-bank.ts");
  const fact = (id: string, account: string, date: string, amountPaise: number, rank = 2) => ({ id, account, date, rank, order: id, amountPaise });
  const facts = [
    fact("03", "bank", "2026-04-02", -2500),
    fact("02", "bank", "2026-04-01", 10000),
    fact("01", "bank", "2026-04-01", 50000, 0),
    fact("04", "cash", "2026-04-02", 700),
    fact("05", "bank", "2026-04-05", 1),
  ];
  const whole = cashBankStatement(facts, "bank");
  assert.deepEqual(whole.rows.map((row) => [row.id, row.balancePaise]), [["01", 50000], ["02", 60000], ["03", 57500], ["05", 57501]]);
  assert.deepEqual([whole.openingBalancePaise, whole.receivedPaise, whole.paidPaise, whole.closingBalancePaise], [0, 60001, 2500, 57501]);
  const window = cashBankStatement(facts, "bank", "2026-04-02", "2026-04-04");
  assert.deepEqual([window.openingBalancePaise, window.rows.length, window.closingBalancePaise], [60000, 1, 57500]);
  assert.deepEqual([...cashBankBalances(facts)], [["bank", 57501], ["cash", 700]]);
  assert.throws(() => cashBankStatement([fact("x", "cash", "2026-04-01", 0.5)], "cash"));
});
