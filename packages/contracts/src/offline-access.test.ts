import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OFFLINE_GRANT_SECONDS, advanceOfflineClock, offlineAccessView, offlineGrantClaimsSchema, offlinePermissionsForRole } from './offline-access.ts';

const id = '01900000-0000-7000-8000-000000000001';
const issuedAt = 1_798_000_000;
const claims = offlineGrantClaimsSchema.parse({ version: 1, issuer: 'pos-api', audience: 'pos-offline', keyId: 'a'.repeat(64), userId: id, businessId: id, businessName: 'Synthetic', deviceId: id,
  role: 'owner', permissions: offlinePermissionsForRole('owner'), membershipSessionVersion: 1, policyVersion: 1, issuedAt, expiresAt: issuedAt + OFFLINE_GRANT_SECONDS, nonce: id });
test('offline authorization expires at exactly seven server-issued days and forbids elevated role permissions', () => {
  assert.equal(offlineGrantClaimsSchema.safeParse({ ...claims, expiresAt: claims.expiresAt + 1 }).success, false);
  assert.equal(offlineGrantClaimsSchema.safeParse({ ...claims, policyVersion: 2 }).success, false);
  assert.equal(offlineGrantClaimsSchema.safeParse({ ...claims, role: 'staff' }).success, false);
  const clock = { acceptedWallMs: 1000, lastWallMs: 1000, acceptedServerMs: issuedAt * 1000, effectiveTimeMs: claims.expiresAt * 1000 - 1, blocked: false };
  assert.equal(offlineAccessView(claims, clock, true).canWrite, true);
  assert.equal(offlineAccessView(claims, { ...clock, effectiveTimeMs: claims.expiresAt * 1000 }, true).reason, 'offline_expired');
  assert.equal(offlineAccessView(claims, clock, false).canWrite, false);
});
test('clock rollback latches across restart, and monotonic or wall elapsed time cannot lengthen a grant', () => {
  const start = { acceptedWallMs: 10000, lastWallMs: 10000, acceptedServerMs: issuedAt * 1000 + 200, effectiveTimeMs: issuedAt * 1000 + 200, blocked: false };
  const advanced = advanceOfflineClock(start, issuedAt, 11000, 1000);
  assert.equal(advanced.effectiveTimeMs, issuedAt * 1000 + 1200);
  const restarted = advanceOfflineClock(advanced, issuedAt, 20000, 0);
  assert.equal(restarted.effectiveTimeMs, issuedAt * 1000 + 10200);
  const rollback = advanceOfflineClock(restarted, issuedAt, 19000, 1000);
  assert.equal(rollback.blocked, true);
  assert.equal(advanceOfflineClock(rollback, issuedAt, 21000, 1000).blocked, true);
  assert.equal(offlineAccessView(claims, rollback, true).canWrite, false);
});
