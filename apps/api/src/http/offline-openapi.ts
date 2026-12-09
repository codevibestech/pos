import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { apiRoutes, openApiPath, offlineGrantClaimsSchema, offlineGrantRequestSchema, offlineGrantResponseSchema, errorResponseSchema } from '@pos/contracts';

// Synthetic signed examples only. The private fixture key was discarded; never use this public pin for deployment.
export const offlineExamplePublicKey = "MCowBQYDK2VwAyEAVDODXC7bKsi6NIXVfp/NfEdgxowsvussRtDIQagYnqs=";
export const offlineGrantExamples = {
  "owner": {
    "payload": "{\"version\":1,\"issuer\":\"pos-api\",\"audience\":\"pos-offline\",\"keyId\":\"e0ab0ff1e1d9f105f831fdc852f92e3d7e41e70747a6130c0f852a419a5865f9\",\"userId\":\"01900000-0000-7000-8000-000000000003\",\"businessId\":\"01900000-0000-7000-8000-000000000004\",\"businessName\":\"Example business\",\"deviceId\":\"01900000-0000-7000-8000-000000000001\",\"membershipSessionVersion\":1,\"role\":\"owner\",\"permissions\":[\"workspace.read\",\"party-bank.read\",\"recovery.export\",\"party.create\",\"party.patch\",\"party.opening\",\"party.archive\",\"party.restore\",\"party.bank\",\"party-category.create\",\"party-category.rename\",\"party-category.archive\",\"party-custom-field.create\",\"party-custom-field.rename\",\"party-custom-field.archive\",\"item.create\",\"item.update\",\"item.delete\",\"item.restore\",\"item-category.create\",\"item-category.update\",\"item-settings.patch\",\"godown.create\",\"godown.patch\",\"stock.opening\",\"stock.adjust\",\"stock.transfer\",\"batch.mutate\",\"serial.opening\",\"item-pricing.patch\",\"item-pricing.put-party\",\"item-pricing.delete-party\",\"business.patch\"],\"policyVersion\":1,\"issuedAt\":1796601600,\"expiresAt\":1797206400,\"nonce\":\"01900000-0000-7000-8000-000000000002\"}",
    "signature": "OXyvgpqWhGETO0SkjRm1UmrZBK0MH_qYITRdzUNL2Z0n6VZ0c0LyO3j1fklB5SeZut4BqN1H-Yi6D0BcSNYNAQ"
  },
  "staff": {
    "payload": "{\"version\":1,\"issuer\":\"pos-api\",\"audience\":\"pos-offline\",\"keyId\":\"e0ab0ff1e1d9f105f831fdc852f92e3d7e41e70747a6130c0f852a419a5865f9\",\"userId\":\"01900000-0000-7000-8000-000000000003\",\"businessId\":\"01900000-0000-7000-8000-000000000004\",\"businessName\":\"Example business\",\"deviceId\":\"01900000-0000-7000-8000-000000000001\",\"membershipSessionVersion\":1,\"role\":\"staff\",\"permissions\":[\"workspace.read\"],\"policyVersion\":1,\"issuedAt\":1796601600,\"expiresAt\":1797206400,\"nonce\":\"01900000-0000-7000-8000-000000000002\"}",
    "signature": "63FZKmTec51kjkJxdoieBMvRje7WVgT3KMQOh_3zsET1dMsqmjeumfh1YsuI3qeYU5_d7PyO6N9sW6moUR5oAA"
  }
};

export function registerOfflinePaths(registry: OpenAPIRegistry) {
  registry.register('OfflineGrantClaims', offlineGrantClaimsSchema);
  registry.registerPath({
    method: 'post', path: openApiPath(apiRoutes.auth, 'offlineGrant'), tags: ['auth'], security: [{ bearerAuth: [] }],
    summary: 'Authorize a registered Windows workspace for seven days offline',
    description: 'Requires a selected-business bearer token, current membership and the matching current unrevoked refresh session. Register a persistent Windows device using POST /auth/switch-business first. Send its deviceId, a fresh nonce and the current secure refreshToken. Send optional financialVersion:1 only from financial-v1 clients: the signed payload then includes financialVersion:1, the immutable registered counterCode and owner financial command permissions. Omitted requests retain the old claims and permission set. Other members still receive reads only. Never infer financial permission from role alone or invent a counter code. The server supplies actor, business, role, membership epoch, explicit operations and an exclusive seven-day write expiry. Only owners receive local writes/private bank/recovery export; other members receive reads. Verify the signature with the deployment Ed25519 public key pinned in the app, then verify OfflineGrantClaims, device/account/business/nonce/keyId and policy version. Keep the exact payload bytes and signature in protected storage. Successful issuance does not rotate tokens, complete bootstrap, post commands or extend old grants locally. Renewal requires another successful online authorization. Expiry pauses writes while retained data/recovery remain available to the previously authorized account. Known online revocation locks cached authorization; disconnected revocation cannot be immediate.',
    request: { body: { required: true, content: { 'application/json': { schema: offlineGrantRequestSchema, example: {
      deviceId: '01900000-0000-7000-8000-000000000001', nonce: '01900000-0000-7000-8000-000000000002', refreshToken: 'current-opaque-refresh-token-from-secure-storage',
    } } } } },
    responses: {
      200: { description: 'Signed authorization; Cache-Control: no-store. payload contains the OfflineGrantClaims fields documented in Components. signature is base64url Ed25519 over the domain prefix plus exact payload bytes. Synthetic owner and read-only member examples use a discarded fixture key, never the deployment key.', headers: { 'Cache-Control': { schema: { type: 'string', example: 'no-store' }, description: 'Do not retain this response in HTTP caches.' } }, content: { 'application/json': { schema: offlineGrantResponseSchema, examples: {
        owner: { summary: 'Owner: supported local operations and private recovery', value: offlineGrantExamples.owner },
        member: { summary: 'Other member: workspace reads only', value: offlineGrantExamples.staff },
      } } } },
      400: { description: 'validation_failed: malformed nonce/device/refresh token or unsupported body/query field. Correct the fields; no grant issued.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'validation_failed', issues: [{ validation: 'uuid', code: 'invalid_string', message: 'Invalid uuid', path: ['nonce'] }] } } } } },
      401: { description: 'unauthorized: absent/invalid/expired bearer. Refresh with the existing rotation flow, then rebuild the body with the current refreshToken.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'unauthorized', message: 'Invalid token' } } } } },
      403: { description: 'business_required, membership_revoked, forbidden, offline_session_invalid or offline_device_required. Reauthenticate/select the business/register the matching Windows device; never fall back to an old grant after a known denial.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'offline_session_invalid', message: 'Offline authorization requires the current live device session.' } } } } },
      404: { description: 'not_found: selected business no longer exists. Retain pending data for authorized recovery.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'not_found', message: 'Business not found' } } } } },
      503: { description: 'offline_not_configured: deployment signing pair missing; ordinary online access remains available. database_unavailable: retry the online issuance with the retained nonce; no business write is performed.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'offline_not_configured', message: 'Offline authorization is not configured on this server.' } } } } },
    },
  });
}
