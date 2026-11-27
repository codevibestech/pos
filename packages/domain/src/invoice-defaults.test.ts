import assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveInvoiceCatalogueDefaults,
  invoiceDueDate,
  invoiceUnitRate,
  defaultInvoiceLineDiscount,
} from "./invoice-defaults.ts";
test("invoice defaults convert prices, respect explicit timing and calculate calendar terms", () => {
  assert.equal(invoiceUnitRate(1000, 12000), 12000);
  assert.equal(invoiceUnitRate(1001, 500), 501);
  assert.equal(
    defaultInvoiceLineDiscount(2000, 10000, { kind: "percent", basisPoints: 1000 }),
    2000,
  );
  assert.equal(defaultInvoiceLineDiscount(2000, 10000, { kind: "fixed", amountPaise: 500 }), 500);
  assert.equal(
    defaultInvoiceLineDiscount(1000, 10000, { kind: "percent", basisPoints: 1000 }, true),
    0,
  );
  assert.equal(invoiceDueDate("2026-11-26", 30), "2026-12-26");
  assert.equal(invoiceDueDate("2028-02-28", 1), "2028-02-29");
  assert.equal(invoiceDueDate("2026-12-31", 1), "2027-01-01");
  assert.throws(() => invoiceDueDate("2026-02-30", 1), RangeError);
  assert.throws(() => invoiceUnitRate(-1), RangeError);
});

test("catalogue resolver handles batch overrides, zero defaults and mixed batch ambiguity", () => {
  const batch = {
    id: "a",
    archivedAt: null,
    salePricePaise: 2000,
    purchasePricePaise: 1000,
    salePriceIncludesTax: true,
    purchasePriceIncludesTax: false,
  };
  const item = {
    type: "product" as const,
    unit: "PCS",
    alternativeUnit: { unit: "BOX", primaryQtyMilli: 12000 },
    salePricePaise: 10000,
    purchasePricePaise: 5000,
    gstRateBp: 1800,
    cessRateBp: 0,
    priceIsInclusive: 0,
    salesDiscount: { kind: "percent" as const, basisPoints: 1000 },
    tracking: {
      mode: "batch" as const,
      batches: [batch, { ...batch, id: "b", salePricePaise: 3000 }],
    },
  };
  const line = { qtyMilli: 1000, stockAllocations: [{ batchId: "a" }] };
  const selected = resolveInvoiceCatalogueDefaults(item, line, "sale");
  assert.equal(selected.values.ratePaise, 2000);
  assert.equal(selected.values.discountPaise, 200);
  assert.equal(selected.values.rateIsInclusive, true);
  assert.equal(resolveInvoiceCatalogueDefaults(item, line, "purchase").values.discountPaise, 0);
  assert.equal(
    resolveInvoiceCatalogueDefaults(item, { ...line, ratePaise: 0, discountPaise: 0 }, "sale")
      .values.ratePaise,
    0,
  );
  assert.equal(
    resolveInvoiceCatalogueDefaults(item, { ...line, sellingUnit: "BOX" }, "sale").stockQtyMilli,
    12000,
  );
  assert.throws(
    () =>
      resolveInvoiceCatalogueDefaults(
        item,
        { ...line, stockAllocations: [{ batchId: "a" }, { batchId: "b" }] },
        "sale",
      ),
    RangeError,
  );
  assert.equal(
    resolveInvoiceCatalogueDefaults(
      item,
      { ...line, stockAllocations: [{ batchId: "a" }, { batchId: "b" }], ratePaise: 1500 },
      "sale",
    ).values.ratePaise,
    1500,
  );
});
