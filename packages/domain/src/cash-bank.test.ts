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
