import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { calcLine } from './gst.ts';
import { invoiceRateForLineTotal } from './invoice-line-rate.ts';

test('quotation rate inversion uses the existing tax and discount calculation', () => {
  const line = { qtyMilli: 2_000, ratePaise: 100_00, gstRateBp: 1800 };
  assert.equal(invoiceRateForLineTotal(line, 'intra', 177_00), 75_00);
  const inclusive = { ...line, qtyMilli: 1500, rateIsInclusive: true, discountPaise: 1000 };
  const found = invoiceRateForLineTotal(inclusive, 'inter', 12_500);
  assert.equal(found, 9_000);
  assert.equal(calcLine({ ...inclusive, ratePaise: found! }, 'inter').totalPaise, 12_500);
});

test('quotation rate inversion preserves a matching rate and rejects impossible or invalid totals', () => {
  const line = { qtyMilli: 2000, ratePaise: 10000, gstRateBp: 0 };
  assert.equal(invoiceRateForLineTotal(line, 'intra', 20_000), 10_000);
  assert.equal(invoiceRateForLineTotal(line, 'intra', 20_001), null);
  assert.equal(invoiceRateForLineTotal({ ...line, qtyMilli: 0 }, 'intra', 0), null);
  assert.equal(invoiceRateForLineTotal({ ...line, discountPaise: 1000 }, 'intra', 0), 500);
});
