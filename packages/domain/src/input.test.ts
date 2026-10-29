import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScaledDecimal } from "./input.ts";
import { financialYearTag, formatInvoiceNumber } from "./series.ts";

test("decimal form input preserves exact paise, quantity and basis points", () => {
  assert.equal(parseScaledDecimal("333.61", 2), 33361);
  assert.equal(parseScaledDecimal("1.005", 2), 101);
  assert.equal(parseScaledDecimal("-1.005", 2), -101);
  assert.equal(parseScaledDecimal("1.5", 3), 1500);
  assert.equal(parseScaledDecimal("18", 2), 1800);
  assert.equal(parseScaledDecimal(".25", 2), 25);
  assert.equal(parseScaledDecimal("90071992547409.91", 2), Number.MAX_SAFE_INTEGER);
  assert.equal(parseScaledDecimal("90071992547409.92", 2), null);
  for (const value of ["", ".", "-", "Infinity", "1e3", "1,000", "1.2.3"]) assert.equal(parseScaledDecimal(value, 2), null);
});
test("shared invoice formatting preserves financial-year boundary and serial padding", () => {
  assert.equal(financialYearTag(2026, 3), "2526");
  assert.equal(financialYearTag(2026, 4), "2627");
  assert.equal(financialYearTag(2099, 12), "9900");
  assert.equal(formatInvoiceNumber("C1", "2526", 1), "INV/C1/2526/0001");
  assert.equal(formatInvoiceNumber("C2", "2526", 10000), "INV/C2/2526/10000");
});
