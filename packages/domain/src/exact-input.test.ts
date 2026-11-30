import test from 'node:test';
import assert from 'node:assert/strict';
import { parseExactScaledDecimal, parseScaledDecimal } from './input.ts';

test('strict invoice input rejects hidden rounding, malformed and unsafe values without changing existing parsing', () => {
  assert.equal(parseExactScaledDecimal('1.23', 2), 123);
  assert.equal(parseExactScaledDecimal('.5', 3), 500);
  assert.equal(parseExactScaledDecimal('1.234', 2), null);
  assert.equal(parseExactScaledDecimal('1.230', 2), null);
  assert.equal(parseExactScaledDecimal('90071992547409.92', 2), null);
  for (const text of ['', '1e3', 'abc', '1,000']) assert.equal(parseExactScaledDecimal(text, 2), null);
  assert.equal(parseExactScaledDecimal('-0.01', 2), -1);
  assert.equal(parseScaledDecimal('1.235', 2), 124);
});
