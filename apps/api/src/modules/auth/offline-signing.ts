import { createPrivateKey, createPublicKey, createHash, sign } from 'node:crypto';
import { OFFLINE_SIGNING_PREFIX, offlineGrantClaimsSchema, offlineGrantResponseSchema, type OfflineGrantClaims } from '@pos/contracts';

export function createOfflineSigner(privateDer: string, publicDer: string) {
  if (!privateDer && !publicDer) return null;
  try {
    const key = createPrivateKey({ key: Buffer.from(privateDer, 'base64'), type: 'pkcs8', format: 'der' });
    const publicKey = createPublicKey({ key: Buffer.from(publicDer, 'base64'), type: 'spki', format: 'der' });
    const derived = createPublicKey(key).export({ format: 'der', type: 'spki' });
    const expected = publicKey.export({ format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ed25519' || !derived.equals(expected)) throw new Error('Invalid signing pair');
    const keyId = createHash('sha256').update(expected).digest('hex');
    return { keyId, issue(input: Omit<OfflineGrantClaims, 'keyId'>) {
      const payload = JSON.stringify(offlineGrantClaimsSchema.parse({ ...input, keyId }));
      return offlineGrantResponseSchema.parse({ payload, signature: sign(null, Buffer.from(OFFLINE_SIGNING_PREFIX + payload), key).toString('base64url') });
    } };
  } catch { throw new Error('Offline grant signing keys must be a matching Ed25519 PKCS8/SPKI base64 pair.'); }
}
