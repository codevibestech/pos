import assert from "node:assert/strict";
import { test } from "node:test";
import {
  itemPricingValuesSchema,
  patchItemPricingSchema,
  putItemPartyPriceSchema,
} from "./item-pricing.ts";
const id = "01939b94-0000-7000-8000-000000000001";
test("price contracts require safe money, a positive primary-unit threshold and strict versioned mutations", () => {
  const wholesale = { minQtyMilli: 3000, pricePaise: 1600, priceIncludesTax: true };
  assert.ok(
    patchItemPricingSchema.safeParse({ mutationId: id, baseVersion: 0, wholesale }).success,
  );
  assert.ok(
    patchItemPricingSchema.safeParse({ mutationId: id, baseVersion: 1, wholesale: null }).success,
  );
  for (const values of [
    { ...wholesale, minQtyMilli: 0 },
    { ...wholesale, minQtyMilli: 1.5 },
    { ...wholesale, pricePaise: -1 },
    { ...wholesale, pricePaise: Number.MAX_SAFE_INTEGER + 1 },
  ])
    assert.equal(
      patchItemPricingSchema.safeParse({ mutationId: id, baseVersion: 0, wholesale: values })
        .success,
      false,
    );
  assert.equal(
    putItemPartyPriceSchema.safeParse({
      mutationId: id,
      baseVersion: 0,
      pricePaise: 0,
      priceIncludesTax: false,
    }).success,
    true,
  );
  assert.equal(
    putItemPartyPriceSchema.safeParse({
      mutationId: id,
      baseVersion: 0,
      pricePaise: 10,
      priceIncludesTax: false,
      businessId: id,
    }).success,
    false,
  );
  assert.equal(
    itemPricingValuesSchema.safeParse({
      wholesale: null,
      partyPrices: [0, 1].map(() => ({ partyId: id, pricePaise: 10, priceIncludesTax: true })),
    }).success,
    false,
  );
});
