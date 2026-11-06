import test from 'node:test';
import assert from 'node:assert/strict';
import { webReturnDestination } from '../src/platform/returnDestination.ts';

test('auth return destinations cannot escape the workspace through absolute URLs or path normalization', () => {
  for (const value of [null, {}, 'https://other.test/app/dashboard', '//other.test', '/app/../../outside', '/app/%2e%2e/outside', '/create-account']) {
    assert.equal(webReturnDestination(value), '/app/dashboard');
  }
  assert.equal(webReturnDestination('/app/settings/users?page=2#pending'), '/app/settings/users?page=2#pending');
});
