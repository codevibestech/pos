import assert from "node:assert/strict";
import { test } from "node:test";
import { createItemSchema, updateItemSchema, deleteItemSchema, resolveItemTaxBasis } from "./items.ts";
const id = "01900000-0000-7000-8000-000000000001";
test('item tax basis preserves independent purchase flags through legacy edits', () => {
  assert.deepEqual(resolveItemTaxBasis(null,{priceIsInclusive:false,salePriceIncludesTax:true}),{salePriceIncludesTax:true,purchasePriceIncludesTax:false});
  assert.deepEqual(resolveItemTaxBasis({priceIsInclusive:1,purchasePriceIncludesTax:false},{priceIsInclusive:false}),{salePriceIncludesTax:false,purchasePriceIncludesTax:false});
  assert.deepEqual(resolveItemTaxBasis({priceIsInclusive:0,purchasePriceIncludesTax:null},{priceIsInclusive:true}),{salePriceIncludesTax:true,purchasePriceIncludesTax:true});
  assert.deepEqual(resolveItemTaxBasis({priceIsInclusive:1,purchasePriceIncludesTax:false},{salePriceIncludesTax:false,purchasePriceIncludesTax:true}),{salePriceIncludesTax:false,purchasePriceIncludesTax:true});
});
test("item writes retain optional retry identities and legacy create/update input", () => {
  assert.equal(createItemSchema.parse({ id, name: "Product", mutationId: id }).mutationId, id);
  assert.equal(
    updateItemSchema.parse({ baseVersion: 1, name: "Changed", mutationId: id }).mutationId,
    id,
  );
  assert.equal(createItemSchema.parse({ id, name: "Legacy" }).mutationId, undefined);
  assert.equal(updateItemSchema.parse({ baseVersion: 1, name: "Legacy" }).mutationId, undefined);
  assert.equal(
    createItemSchema.safeParse({ id, name: "Product", mutationId: "invalid" }).success,
    false,
  );
});
test("item deletion requires a bounded displayed version and refuses undeclared fields", () => {
  for (const request of [
    undefined,
    {},
    { baseVersion: 0 },
    { baseVersion: 1.5 },
    { baseVersion: 2147483647 },
    { baseVersion: 1, mutationId: "invalid" },
    { baseVersion: 1, businessId: id },
  ]) {
    assert.equal(deleteItemSchema.safeParse(request).success, false);
  }
  assert.deepEqual(deleteItemSchema.parse({ baseVersion: 2, mutationId: id }), {
    baseVersion: 2,
    mutationId: id,
  });
});
