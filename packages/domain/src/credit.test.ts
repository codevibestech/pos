import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageingBucket, exceedsCreditLimit } from './credit.ts';

test('credit enforcement handles limits, advances, boundary paise and cash sales', () => {
  assert.equal(exceedsCreditLimit(1000, 1, 1000), true);
  assert.equal(exceedsCreditLimit(999, 1, 1000), false);
  assert.equal(exceedsCreditLimit(-1000, 1000, 0), false);
  assert.equal(exceedsCreditLimit(0, 1, 0), true);
  assert.equal(exceedsCreditLimit(2000, 0, 1000), false);
  assert.equal(exceedsCreditLimit(1000, 2000, null), false);
  assert.throws(() => exceedsCreditLimit(0, -1, 1000));
});
test('ageing buckets have explicit calendar-day boundaries and unknown due dates', () => {
  assert.equal(ageingBucket(null), 'undated');
  assert.equal(ageingBucket(-1), 'upcoming');
  assert.equal(ageingBucket(0), 'due-today');
  assert.equal(ageingBucket(1), 'overdue-1-15');
  assert.equal(ageingBucket(15), 'overdue-1-15');
  assert.equal(ageingBucket(16), 'overdue-16-30');
  assert.equal(ageingBucket(30), 'overdue-16-30');
  assert.equal(ageingBucket(31), 'overdue-31-plus');
});
