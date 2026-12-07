import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify, createPublicKey } from 'node:crypto';
import { OFFLINE_GRANT_SECONDS, OFFLINE_SIGNING_PREFIX, offlinePermissionsForRole } from '@pos/contracts';
import { createOfflineSigner } from './offline-signing.ts';

test('offline signatures require a matching asymmetric key pair and domain separation', () => {
  const pair = generateKeyPairSync('ed25519');
  const privateKey = pair.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const publicKey = pair.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const signer = createOfflineSigner(privateKey, publicKey)!;
  const id = '01900000-0000-7000-8000-000000000001';
  const envelope = signer.issue({ version: 1, issuer: 'pos-api', audience: 'pos-offline', userId: id, businessId: id, deviceId: id, nonce: id,
    businessName: 'Synthetic', role: 'owner', permissions: offlinePermissionsForRole('owner'), policyVersion: 1, membershipSessionVersion: 1, issuedAt: 1000, expiresAt: 1000 + OFFLINE_GRANT_SECONDS });
  const key = createPublicKey({ key: Buffer.from(publicKey, 'base64'), format: 'der', type: 'spki' });
  assert.equal(verify(null, Buffer.from(OFFLINE_SIGNING_PREFIX + envelope.payload), key, Buffer.from(envelope.signature, 'base64url')), true);
  assert.equal(verify(null, Buffer.from(envelope.payload), key, Buffer.from(envelope.signature, 'base64url')), false);
  assert.throws(() => createOfflineSigner(privateKey, generateKeyPairSync('ed25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64')), /matching Ed25519/);
  assert.throws(() => createOfflineSigner('', publicKey), /matching Ed25519/);
  assert.equal(createOfflineSigner('', ''), null);
});
