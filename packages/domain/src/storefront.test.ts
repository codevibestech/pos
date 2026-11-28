import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateStorefrontQuote } from "./storefront.ts";
const inputs = [
  {
    itemId: "printer",
    name: "Printer",
    unit: "PCS",
    qtyMilli: 2000,
    ratePaise: 200000,
    gstRateBp: 150,
    rateIsInclusive: true,
  },
  { itemId: "bread", name: "Bread", unit: "PCS", qtyMilli: 1000, ratePaise: 1500, gstRateBp: 0 },
];
const delivery = {
  minimumOrderPaise: 0,
  deliveryChargePaise: 0,
  freeDeliveryEnabled: false,
  freeDeliveryMinimumPaise: 0,
};
test("storefront quote preserves inclusive tax and screenshot totals", () => {
  const result = calculateStorefrontQuote(inputs, delivery);
  assert.equal(result.totalPaise, 401500);
  assert.equal(result.taxablePaise, 395589);
  assert.equal(result.taxPaise, 5911);
  assert.equal(result.lines.length, 2);
});
test("minimum and free-delivery boundaries use item total before delivery", () => {
  assert.throws(() =>
    calculateStorefrontQuote(inputs, {
      ...delivery,
      minimumOrderPaise: 401501,
      deliveryChargePaise: 500,
    }),
  );
  assert.equal(
    calculateStorefrontQuote(inputs, {
      ...delivery,
      minimumOrderPaise: 401500,
      deliveryChargePaise: 500,
    }).totalPaise,
    402000,
  );
  assert.equal(
    calculateStorefrontQuote(inputs, {
      ...delivery,
      deliveryChargePaise: 500,
      freeDeliveryEnabled: true,
      freeDeliveryMinimumPaise: 401500,
    }).totalPaise,
    401500,
  );
});
