import test from "node:test";
import assert from "node:assert/strict";
import { cashMovementFormSchema } from "./cash-bank-preview.ts";

test("cash drafts require active distinct transfer accounts and exact positive amounts", () => {
  const schema = cashMovementFormSchema("2026-11-30", ["cash", "bank"]);
  const value = {
    sourceId: "cash",
    destinationId: "bank",
    kind: "transfer",
    date: "2026-11-30",
    amount: "0.01",
    remarks: "",
  };
  assert.equal(schema.safeParse(value).success, true);
  for (const change of [
    { destinationId: "cash" },
    { destinationId: "" },
    { sourceId: "archived" },
    { date: "2026-02-30" },
    { date: "2026-12-01" },
    { amount: "0" },
    { amount: "-1" },
    { amount: "1.001" },
    { amount: "1e5" },
  ])
    assert.equal(schema.safeParse({ ...value, ...change }).success, false);
});
