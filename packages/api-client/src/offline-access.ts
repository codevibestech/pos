import { OFFLINE_SIGNING_PREFIX, offlineGrantClaimsSchema, offlineGrantResponseSchema, type LocalWorkspaceScope, type OfflineGrantClaims } from '@pos/contracts';

/** Platform injects its cryptographic verifier and pinned key identity; never trust a response key. */
export async function verifyOfflineGrant(input: unknown, expected: LocalWorkspaceScope & { deviceId: string; nonce: string; keyId: string },
  verify: (data: string, signature: string) => boolean | Promise<boolean>,
): Promise<OfflineGrantClaims> {
  const envelope = offlineGrantResponseSchema.parse(input);
  if (!await verify(OFFLINE_SIGNING_PREFIX + envelope.payload, envelope.signature)) throw new Error('Offline grant signature is invalid.');
  const claims = offlineGrantClaimsSchema.parse(JSON.parse(envelope.payload));
  if (claims.userId !== expected.userId || claims.businessId !== expected.businessId || claims.deviceId !== expected.deviceId ||
      claims.nonce !== expected.nonce || claims.keyId !== expected.keyId) throw new Error('Offline grant scope or issuance identity changed.');
  return claims;
}

/** Only temporary connectivity failures may resume offline access; denials/storage errors never do. */
export function permitsOfflineFallback(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if ('status' in error && typeof error.status === 'number')
    return error.status >= 500 || [408, 429].includes(error.status);
  return error instanceof TypeError || ['AbortError', 'TimeoutError'].includes(error.name);
}
