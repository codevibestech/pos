import assert from "node:assert/strict";
import { test } from "node:test";
import { expenseDraftPreviewSchema, expenseItemPreviewSchema } from "@pos/contracts";
import { expensePreviewTotals } from "./expensePreview.ts";

test("expense preview uses exact shared tax/charge/discount calculations without posting", () => {
  const item = expenseItemPreviewSchema.parse({
    id: "01900000-0000-7000-8000-000000000001",
    name: "Test",
    type: "Service",
    price: "100",
    inclusive: false,
    unit: "PCS",
    hsn: "",
    gstRateBp: 1800,
    itc: "Eligible",
  });
  const draft = expenseDraftPreviewSchema.parse({
    withGst: true,
    party: "",
    categoryId: "test",
    prefix: "EX/",
    sequence: "1",
    originalNumber: "",
    date: "2026-11-30",
    paymentMode: "Cash",
    note: "",
    amount: "0",
    lines: [{ ...item, lineId: item.id, qty: "2" }],
    charges: [{ id: item.id, name: "Delivery", amount: "10", gstRateBp: 0 }],
    discountType: "amount",
    discount: "6",
  });
  assert.equal(expensePreviewTotals(draft).totalPaise, 24000);
  assert.throws(() => expensePreviewTotals({ ...draft, discount: "9999" }));
  assert.equal(
    expenseDraftPreviewSchema.safeParse({ ...draft, date: "2026-02-30" }).success,
    false,
  );
  assert.equal(
    expenseDraftPreviewSchema.safeParse({ ...draft, lines: [{ ...draft.lines[0], qty: "1.0001" }] })
      .success,
    false,
  );
});
