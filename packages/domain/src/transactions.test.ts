import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calcInvoice } from './gst.ts';
import { returnedAmount, transactionBalanceEffect } from './transactions.ts';

test('transaction direction follows cash/document flow independently of party type', () => {
  assert.equal(transactionBalanceEffect('sale', 12000), 12000);
  assert.equal(transactionBalanceEffect('purchase', 12000), -12000);
  assert.equal(transactionBalanceEffect('payment-in', 5000), -5000);
  assert.equal(transactionBalanceEffect('payment-out', 5000), 5000);
  assert.equal(transactionBalanceEffect('sales-return', 12000), -12000);
  assert.equal(transactionBalanceEffect('purchase-return', 12000), 12000);
  assert.throws(() => transactionBalanceEffect('sale', Number.MAX_SAFE_INTEGER + 1));
});
test('partial returns preserve odd paise, signed rounding and quantity limits', () => {
  assert.deepEqual([0, 1, 2].map(prior => returnedAmount(100, 3, prior, 1)), [33, 34, 33]);
  assert.equal(returnedAmount(-1, 3, 1, 1), -1);
  assert.throws(() => returnedAmount(100, 3, 2, 2));
  assert.throws(() => returnedAmount(100, 0, 0, 1));
});

test('invoice aggregation rejects unsafe totals before storing financial facts', () => {
  const line = { qtyMilli: 1000, ratePaise: 4503599627370496, gstRateBp: 0 };
  assert.throws(() => calcInvoice([line, line], 'intra', { roundOff: false }), RangeError);
});
