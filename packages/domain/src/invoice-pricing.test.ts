import assert from "node:assert/strict";
import { test } from "node:test";
import { calcInvoice, type InvoiceLine } from "./gst.ts";
import {
  allocateInvoicePaise,
  calcInvoiceWithPricing,
  prorateInvoiceLine,
  summarizeInvoicePricing,
  type PricedLineTax,
  type InvoicePricingOptions,
} from "./invoice-pricing.ts";
import { sumPaise } from "./money.ts";

const mixed: InvoiceLine[] = [
  { qtyMilli: 1000, ratePaise: 10000, gstRateBp: 500 },
  { qtyMilli: 1000, ratePaise: 10000, gstRateBp: 1800 },
];
const delivery = { id: "delivery", name: "Delivery", amountPaise: 2000, gstRateBp: 1800 };
test("existing calculations and no-pricing output remain compatible", () => {
  for (const supply of ["intra", "inter"] as const)
    for (const roundOff of [true, false])
      assert.deepEqual(
        calcInvoiceWithPricing(mixed, supply, { roundOff }),
        calcInvoice(mixed, supply, { roundOff }),
      );
  assert.equal(calcInvoiceWithPricing(mixed, "intra").totalPaise, 22300);
});
test("posted reference invoice #31: mixed GST, charge, after-tax discount and rounding", () => {
  const result = calcInvoiceWithPricing(mixed, "intra", {
    invoiceDiscount: { timing: "after-tax", type: "percentage", rateBp: 1000 },
    additionalCharges: [delivery],
    roundOff: true,
  });
  assert.equal(result.taxablePaise, 22000);
  assert.equal(result.cgstPaise, 1330);
  assert.equal(result.sgstPaise, 1330);
  assert.equal(result.pricing!.invoiceDiscountPaise, 2466);
  assert.equal(result.subTotalPaise, 22194);
  assert.equal(result.roundOffPaise, 6);
  assert.equal(result.totalPaise, 22200);
  assert.equal(sumPaise(result.lines.map((line) => line.pricing!.afterTaxDiscountPaise)), 2466);
});
test("before-tax percentage and fixed discounts exclude charges and reduce each tax rate", () => {
  const percent = calcInvoiceWithPricing(mixed, "intra", {
    invoiceDiscount: { timing: "before-tax", type: "percentage", rateBp: 1000 },
  });
  assert.equal(percent.taxablePaise, 18000);
  assert.equal(percent.cgstPaise + percent.sgstPaise, 2070);
  assert.equal(percent.totalPaise, 20070);
  const fixed = calcInvoiceWithPricing(mixed, "intra", {
    invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 3000 },
    additionalCharges: [delivery],
  });
  assert.equal(fixed.taxablePaise, 19000);
  assert.equal(fixed.totalPaise, 21315);
  assert.deepEqual(
    fixed.lines.map((line) => line.pricing!.beforeTaxDiscountPaise),
    [1500, 1500],
  );
});
test("inclusive prices, IGST, cess and multiple charges retain their own tax breakdowns", () => {
  const result = calcInvoiceWithPricing(
    [
      {
        qtyMilli: 1000,
        ratePaise: 12600,
        gstRateBp: 1400,
        cessRateBp: 1200,
        rateIsInclusive: true,
      },
    ],
    "inter",
    {
      invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 1000 },
      additionalCharges: [
        delivery,
        { id: "free", name: "Packing", amountPaise: 150, gstRateBp: 0 },
      ],
    },
  );
  assert.equal(result.lines[0]!.taxablePaise, 9000);
  assert.equal(result.lines[0]!.igstPaise, 1260);
  assert.equal(result.lines[0]!.cessPaise, 1080);
  assert.equal(result.igstPaise, 1620);
  assert.equal(result.cgstPaise + result.sgstPaise, 0);
  assert.equal(result.totalPaise, 13850);
});
test("cent allocations use stable largest remainders and exact BigInt weights", () => {
  assert.deepEqual(allocateInvoicePaise(2, [1, 1, 1]), [1, 1, 0]);
  assert.deepEqual(allocateInvoicePaise(1, [0, 1]), [0, 1]);
  assert.deepEqual(allocateInvoicePaise(0, [0, 0]), [0, 0]);
  assert.equal(
    sumPaise(
      allocateInvoicePaise(Number.MAX_SAFE_INTEGER, [
        Number.MAX_SAFE_INTEGER,
        Number.MAX_SAFE_INTEGER,
      ]),
    ),
    Number.MAX_SAFE_INTEGER,
  );
  assert.throws(() => allocateInvoicePaise(1, [0, 0]), RangeError);
  assert.throws(() => allocateInvoicePaise(1, [-1, 2]), RangeError);
});
test("pricing rejects overdiscounts, ambiguous discounts, unsafe inputs and invalid round off", () => {
  const bad: InvoicePricingOptions[] = [
    { invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 20001 } },
    { invoiceDiscount: { timing: "after-tax", type: "amount", amountPaise: 22301 } },
    { invoiceDiscount: { timing: "after-tax", type: "percentage", rateBp: 10001 } },
    { manualRoundOffPaise: 100 },
    { manualRoundOffPaise: 1, roundOff: true },
    { additionalCharges: [delivery, delivery] },
    { additionalCharges: [{ ...delivery, gstRateBp: -1 }] },
  ];
  for (const options of bad)
    assert.throws(() => calcInvoiceWithPricing(mixed, "intra", options), RangeError);
  assert.throws(
    () =>
      calcInvoiceWithPricing([{ ...mixed[0]!, discountPaise: 1 }], "intra", {
        invoiceDiscount: { timing: "before-tax", type: "amount", amountPaise: 1 },
      }),
    RangeError,
  );
  assert.throws(
    () => calcInvoiceWithPricing([{ ...mixed[0]!, discountPaise: 10001 }], "intra"),
    RangeError,
  );
  assert.throws(
    () =>
      calcInvoiceWithPricing([{ ...mixed[0]!, ratePaise: Number.MAX_SAFE_INTEGER + 1 }], "intra"),
    RangeError,
  );
  assert.throws(
    () =>
      calcInvoiceWithPricing([{ ...mixed[0]!, ratePaise: 0 }], "intra", {
        manualRoundOffPaise: -1,
      }),
    RangeError,
  );
});
test("partial returns reconcile original charges, discounts, taxes and signed rounding exactly", () => {
  for (const supply of ["intra", "inter"] as const)
    for (const timing of ["before-tax", "after-tax"] as const)
      for (const manualRoundOffPaise of [-17, 0, 31]) {
        const posted = calcInvoiceWithPricing(
          mixed.map((line) => ({ ...line, qtyMilli: 3000, ratePaise: 1037 })),
          supply,
          {
            invoiceDiscount: { timing, type: "percentage", rateBp: 1777 },
            additionalCharges: [delivery],
            manualRoundOffPaise,
          },
        );
        const returned: (PricedLineTax & { qtyMilli: number })[] = [];
        let refunded = 0;
        const taxSums = [0, 0, 0, 0, 0];
        for (let index = 0; index < posted.lines.length; index++) {
          const original = { ...posted.lines[index]!, qtyMilli: 3000 };
          const prior: (PricedLineTax & { qtyMilli: number })[] = [];
          for (const qtyMilli of [1, 999, 1000, 1000]) {
            const portion = { ...prorateInvoiceLine(original, prior, qtyMilli), qtyMilli };
            prior.push(portion);
            returned.push(portion);
            const result = summarizeInvoicePricing([portion], posted.pricing!);
            assert.ok(result.totals.totalPaise >= 0);
            refunded += result.totals.totalPaise;
            ["taxablePaise", "cgstPaise", "sgstPaise", "igstPaise", "cessPaise"].forEach(
              (key, k) => {
                taxSums[k]! += result.totals[key as keyof typeof result.totals];
              },
            );
          }
          assert.throws(() => prorateInvoiceLine(original, prior, 1), RangeError);
        }
        assert.equal(refunded, posted.totalPaise);
        assert.deepEqual(taxSums, [
          posted.taxablePaise,
          posted.cgstPaise,
          posted.sgstPaise,
          posted.igstPaise,
          posted.cessPaise,
        ]);
        assert.equal(
          summarizeInvoicePricing(returned, posted.pricing!).pricing.invoiceDiscountPaise,
          posted.pricing!.invoiceDiscountPaise,
        );
      }
});
test("fully discounted tiny values cannot produce negative refunds from component rounding", () => {
  for (let value = 0; value < 25; value++) {
    const posted = calcInvoiceWithPricing(
      [{ qtyMilli: 3000, ratePaise: value, gstRateBp: 1800, cessRateBp: 1200 }],
      "intra",
      {
        invoiceDiscount: { timing: "after-tax", type: "percentage", rateBp: 10000 },
        additionalCharges: [{ ...delivery, amountPaise: value }],
        manualRoundOffPaise: 1,
      },
    );
    const original = { ...posted.lines[0]!, qtyMilli: 3000 };
    const prior: (PricedLineTax & { qtyMilli: number })[] = [];
    for (let i = 0; i < 3; i++) {
      const portion = { ...prorateInvoiceLine(original, prior, 1000), qtyMilli: 1000 };
      assert.ok(summarizeInvoicePricing([portion], posted.pricing!).totals.totalPaise >= 0);
      prior.push(portion);
    }
    assert.equal(summarizeInvoicePricing(prior, posted.pricing!).totals.totalPaise, 1);
  }
});
test("free item quantities allocate charges and legacy return amounts still reconcile", () => {
  const posted = calcInvoiceWithPricing(
    mixed.map((line) => ({ ...line, ratePaise: 0 })),
    "intra",
    { additionalCharges: [delivery] },
  );
  assert.equal(
    sumPaise(posted.lines.map((line) => line.pricing!.additionalCharges[0]!.totalPaise)),
    2360,
  );
  const legacy = calcInvoice(mixed, "intra", { roundOff: false });
  assert.deepEqual(
    prorateInvoiceLine({ ...legacy.lines[0]!, qtyMilli: 1000 }, [], 1000),
    legacy.lines[0],
  );
});
