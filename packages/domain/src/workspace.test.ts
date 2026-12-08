import { test } from "node:test";
import assert from "node:assert/strict";
import { sumQuantities, invoiceOutstandingPaise } from "./workspace.ts";

test("workspace stock aggregation remains exact across large cancelling movements", () => {
  assert.equal(sumQuantities([Number.MAX_SAFE_INTEGER, 1000, -Number.MAX_SAFE_INTEGER]), 1000);
  assert.throws(() => sumQuantities([Number.MAX_SAFE_INTEGER, 1]), RangeError);
});
test("outstanding includes initial payments, dated allocations and returns once", () => {
  assert.equal(invoiceOutstandingPaise(10001, [1000], [2000], [3000]), 4001);
  assert.equal(invoiceOutstandingPaise(100, [], [200], []), 0);
});
