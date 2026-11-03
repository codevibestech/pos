import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sumPaise } from './money.ts';

test('sumPaise sums and cancels exactly even when intermediate totals exceed safe integers', () => {
  assert.equal(sumPaise([]), 0);
  assert.equal(sumPaise([101, 200, -1]), 300);
  assert.equal(sumPaise([Number.MAX_SAFE_INTEGER, 1, -Number.MAX_SAFE_INTEGER]), 1);
  assert.throws(() => sumPaise([Number.MAX_SAFE_INTEGER, 1]), RangeError);
  for (const value of [0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => sumPaise([value]), TypeError);
});
