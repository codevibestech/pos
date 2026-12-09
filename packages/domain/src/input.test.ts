import { test } from "node:test";
import assert from "node:assert/strict";
import { parseScaledDecimal, formatScaledInteger } from "./input.ts";

test('editable scaled text round trips every paise at integer limits', () => {
  for (const value of [0, 1, -1, 100, 101, Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER]) {
    assert.equal(parseScaledDecimal(formatScaledInteger(value, 2), 2), value === 0 ? 0 : value);
  }
  assert.equal(formatScaledInteger(1, 2), '0.01');
  assert.equal(formatScaledInteger(-123, 2), '-1.23');
  assert.equal(formatScaledInteger(Number.MAX_SAFE_INTEGER, 2), '90071992547409.91');
  assert.throws(() => formatScaledInteger(0.5, 2), RangeError);
});
import { deviceQuotationSerial, financialYearTag, formatDeviceQuotationNumber, formatInvoiceNumber, formatQuotationNumber } from "./series.ts";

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
  assert.equal(formatQuotationNumber('Q-', 42), 'Q-0042');
  assert.equal(formatQuotationNumber('EST-', 42, 6), 'EST-000042');
  assert.equal(formatQuotationNumber('', 10000), '10000');
  assert.equal(formatDeviceQuotationNumber("C1", "2627", 7), "QTN/C1/2627/0007");
  assert.equal(deviceQuotationSerial("QTN/C1/2627/0007", "C1", "2627"), 7);
  assert.equal(deviceQuotationSerial("QTN/C1/2627/12345", "C1", "2627"), 12345);
  for (const other of ["QTN/C1/2627/007", "QTN/C1/2627/0000", "QTN/C1/2627/00007", "QTN/C2/2627/0007", "QTN/C1/2526/0007", "INV/C1/2627/0007"])
    assert.equal(deviceQuotationSerial(other, "C1", "2627"), null, other);
});
