import assert from "node:assert/strict";
import { test } from "node:test";
import { createTransactionSchema, postedTransactionSchema } from "./transactions.ts";
import { transactionInvoiceDiscountSchema } from "./invoice-pricing.ts";

const id = "01939b94-0000-7000-8000-000000000001";
const input = {
  id,
  mutationId: id,
  partyId: id,
  kind: "sale",
  number: "INV/C1/2627/0001",
  date: "2026-05-01",
  supplyType: "intra",
  lines: [{ id, itemId: id, qtyMilli: 1000, ratePaise: 10000, gstRateBp: 1800 }],
};
test("strict pricing inputs use one discount representation and unique charge IDs", () => {
  assert.ok(
    createTransactionSchema.safeParse({
      ...input,
      invoiceDiscount: { timing: "after-tax", type: "percentage", rateBp: 1000 },
      additionalCharges: [{ id, name: "Delivery", amountPaise: 1000 }],
    }).success,
  );
  assert.equal(createTransactionSchema.parse(input).invoiceDiscount, undefined);
  assert.equal(
    transactionInvoiceDiscountSchema.safeParse({
      timing: "after-tax",
      type: "percentage",
      rateBp: 1000,
      amountPaise: 10,
    }).success,
    false,
  );
  for (const extra of [
    { invoiceDiscount: { timing: "after-tax", type: "percentage", rateBp: 10001 } },
    { manualRoundOffPaise: 100 },
    { manualRoundOffPaise: 1, roundOff: true },
    { additionalCharges: [1, 2].map(() => ({ id, name: "Charge", amountPaise: 100 })) },
    { additionalCharges: [{ id, name: "", amountPaise: 100 }] },
    { additionalCharges: [{ id, name: "Charge", amountPaise: 0.1 }] },
    { pricing: { invoiceDiscountPaise: 1 } },
  ])
    assert.equal(createTransactionSchema.safeParse({ ...input, ...extra }).success, false);
  assert.equal(
    createTransactionSchema.safeParse({
      ...input,
      lines: [{ ...input.lines[0], discountPaise: 1 }],
      invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 100 },
    }).success,
    false,
  );
});
test("historical posted documents still parse without pricing metadata", () => {
  const document = postedTransactionSchema.parse({
    id,
    businessId: id,
    createdByUserId: id,
    deviceId: id,
    kind: "sale",
    number: input.number,
    date: input.date,
    partyId: id,
    partyNameSnapshot: "Historical party",
    partyGstinSnapshot: null,
    partyAddressSnapshot: null,
    dueDate: null,
    supplyType: "intra",
    sourceId: null,
    note: "",
    lines: [
      {
        ...input.lines[0],
        grossPaise: 10000,
        discountPaise: 0,
        taxablePaise: 10000,
        cgstPaise: 900,
        sgstPaise: 900,
        igstPaise: 0,
        cessPaise: 0,
        totalPaise: 11800,
        nameSnapshot: "Item",
        hsnSnapshot: null,
        unitSnapshot: "PCS",
        sourceLineId: null,
      },
    ],
    payments: [],
    totals: {
      taxablePaise: 10000,
      cgstPaise: 900,
      sgstPaise: 900,
      igstPaise: 0,
      cessPaise: 0,
      subTotalPaise: 11800,
      roundOffPaise: 0,
      totalPaise: 11800,
    },
    balanceEffectPaise: 11800,
    createdAt: "2026-05-01T00:00:00Z",
  });
  assert.equal(document.pricing, undefined);
  assert.equal(document.lines[0]!.pricing, undefined);
});
