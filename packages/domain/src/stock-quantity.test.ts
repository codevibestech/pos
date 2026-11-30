import assert from "node:assert/strict";
import test from "node:test";
import { primaryStockQuantity } from "./money.ts";

test("stock conversion preserves exact primary quantities and rejects precision loss", () => {
  assert.equal(primaryStockQuantity(1000, 500), 500);
  assert.equal(primaryStockQuantity(250, 12000), 3000);
  assert.equal(primaryStockQuantity(1000, 1000), 1000);
  assert.throws(() => primaryStockQuantity(1, 500), /three primary-unit/);
  assert.throws(() => primaryStockQuantity(Number.MAX_SAFE_INTEGER, 2000), /supported quantity/);
  assert.throws(() => primaryStockQuantity(0, 1000), /positive safe/);
});
