import { z } from 'zod';
import { isFinancialCommand } from './offline-financial.ts';
import { roleSchema } from './roles.ts';
import { uuidSchema } from './primitives.ts';
import { authConfigResponseSchema, businessSummarySchema } from './auth.ts';
import { localCommandOperationSchema, localWorkspaceScopeSchema } from './local-storage.ts';
import { isStaffCommand } from './staff.ts';
import { isQuotationCommand } from './quotations.ts';
import { isCashBankCommand } from './cash-bank.ts';

export const OFFLINE_GRANT_SECONDS = 7 * 24 * 60 * 60;
export const OFFLINE_POLICY_VERSION = 1;
export const OFFLINE_SIGNING_PREFIX = 'POS-OFFLINE-GRANT-V1\0';
export const offlinePermissionSchema = z.union([
  z.enum(['workspace.read', 'party-bank.read', 'recovery.export']), localCommandOperationSchema,
]);
export type OfflinePermission = z.infer<typeof offlinePermissionSchema>;
export function offlinePermissionsForRole(role: z.infer<typeof roleSchema>, financial=false, staff=false, quotation=false, cashBank=false): OfflinePermission[] {
  return role === 'owner'
    ? ['workspace.read', 'party-bank.read', 'recovery.export', ...localCommandOperationSchema.options.filter(operation=>
      (financial || !isFinancialCommand(operation)) && (staff || !isStaffCommand(operation)) && (quotation || !isQuotationCommand(operation)) && (cashBank || !isCashBankCommand(operation)))]
    : ['workspace.read'];
}
export const offlineGrantInputSchema = z.object({
  financialVersion:z.literal(1).optional().describe('Opt in to financial-v1 local commands and a signed device counter code. Omit for legacy permissions.'),
  staffVersion:z.literal(1).optional().describe('Opt in to staff-v1 owner commands (staff.create, staff.update, staff.attendance, staff.settings). Omit for legacy permissions.'),
  quotationVersion:z.literal(1).optional().describe('Opt in to quotation-v1 owner commands (quotation.create, quotation.update, quotation.cancel, quotation.convert). Requires financialVersion:1 for the signed counter code. Omit for legacy permissions.'),
  cashBankVersion:z.literal(1).optional().describe('Opt in to cash-bank-v1 owner commands (cash-bank.entry). Requires financialVersion:1. Omit for legacy permissions.'),
  deviceId: uuidSchema.describe('Persistent device UUID already registered in the selected business/session.'),
  nonce: uuidSchema.describe('Fresh client UUID for this issuance attempt. Verify the signed nonce before retaining the response.'),
}).strict();
export const offlineGrantRequestSchema = offlineGrantInputSchema.extend({
  refreshToken: z.string().min(20).max(256).describe('Current opaque refresh token from secure storage. Proves the matching unrevoked device session; never sent to the renderer or retained in the grant.'),
});
export type OfflineGrantInput = z.infer<typeof offlineGrantInputSchema>;
export const offlineGrantClaimsSchema = z.object({
  version: z.literal(1).describe('Signed envelope format version.'),
  financialVersion:z.literal(1).optional(),counterCode:z.string().min(1).max(32).optional(),
  staffVersion:z.literal(1).optional().describe('Present when the grant includes staff-v1 owner commands.'),
  quotationVersion:z.literal(1).optional().describe('Present when the grant includes quotation-v1 owner commands.'),
  cashBankVersion:z.literal(1).optional().describe('Present when the grant includes cash-bank-v1 owner commands.'),
  issuer: z.literal('pos-api').describe('Domain-separated grant issuer; this grant is never an API access token.'),
  audience: z.literal('pos-offline').describe('Offline POS authorization only.'),
  keyId: z.string().regex(/^[a-f0-9]{64}$/).describe('SHA-256 of the pinned Ed25519 public SPKI DER, identifying this deployment key.'),
  userId: uuidSchema.describe('Account supplied by verified server authentication.'),
  businessId: uuidSchema.describe('Selected business from the bearer token, never from request input.'),
  businessName: z.string().min(1).max(200).describe('Current business name for the offline workspace selector.'),
  deviceId: uuidSchema.describe('Registered Windows workspace device, matching the live session.'),
  membershipSessionVersion: z.number().int().positive().describe('Current membership security epoch; uploads still require live membership.'),
  role: roleSchema.describe('Current coarse membership role. Detailed cross-module permissions remain deferred.'),
  permissions: z.array(offlinePermissionSchema).max(100).describe('Explicit local reads/recovery/command operations. Only owners receive writes and private bank access.'),
  policyVersion: z.literal(OFFLINE_POLICY_VERSION).describe('Offline policy version understood by this client.'),
  issuedAt: z.number().int().safe().nonnegative().describe('Server issuance time, Unix seconds.'),
  expiresAt: z.number().int().safe().nonnegative().describe('Server-supplied exclusive write expiry, exactly issuedAt + 604800 seconds.'),
  nonce: uuidSchema.describe('Echo of this issuance request, signed to prevent accepting an unrelated response.'),
}).strict().superRefine((value, ctx) => {
  if (Boolean(value.financialVersion)!==Boolean(value.counterCode) || (value.quotationVersion===1 && value.financialVersion!==1) || (value.cashBankVersion===1 && value.financialVersion!==1) || value.expiresAt - value.issuedAt !== OFFLINE_GRANT_SECONDS || new Set(value.permissions).size !== value.permissions.length ||
      value.permissions.some(permission => !offlinePermissionsForRole(value.role,value.financialVersion===1,value.staffVersion===1,value.quotationVersion===1,value.cashBankVersion===1).includes(permission)))
    ctx.addIssue({ code: 'custom', message: 'Invalid offline duration or role permissions' });
});
export type OfflineGrantClaims = z.infer<typeof offlineGrantClaimsSchema>;
export const offlineGrantResponseSchema = z.object({
  payload: z.string().min(1).max(16384).describe('Exact UTF-8 JSON claims string. Verify Ed25519 over POS-OFFLINE-GRANT-V1 followed by a NUL byte followed by these exact bytes; do not reserialize before verifying.'),
  signature: z.string().regex(/^[A-Za-z0-9_-]{86}$/).describe('64-byte Ed25519 signature encoded as unpadded base64url. Use the deployment public key pinned in the app, never a key supplied alongside this response.'),
}).strict();
export type OfflineGrantResponse = z.infer<typeof offlineGrantResponseSchema>;

export const offlineClockSchema = z.object({
  acceptedWallMs: z.number().int().safe().nonnegative(), acceptedServerMs: z.number().int().safe().nonnegative(), lastWallMs: z.number().int().safe().nonnegative(),
  effectiveTimeMs: z.number().int().safe().nonnegative(), blocked: z.boolean(),
}).strict();
export type OfflineClock = z.infer<typeof offlineClockSchema>;
/** Platform supplies wall time and elapsed monotonic time; no clock reads in portable code. */
export function advanceOfflineClock(clock: OfflineClock, issuedAt: number, wallMs: number, elapsedMs: number) {
  const blocked = clock.blocked || wallMs < clock.lastWallMs || !Number.isSafeInteger(wallMs) || !Number.isFinite(elapsedMs) || elapsedMs < 0;
  return offlineClockSchema.parse({ ...clock, blocked, lastWallMs: Math.max(clock.lastWallMs, wallMs),
    effectiveTimeMs: Math.ceil(Math.max(clock.effectiveTimeMs + Math.max(0, elapsedMs), Math.max(issuedAt * 1000, clock.acceptedServerMs) + Math.max(0, wallMs - clock.acceptedWallMs))) });
}
export const offlineAccessReasonSchema = z.enum(['ready', 'offline_expired', 'clock_rollback', 'bootstrap_required']);
export const offlineAccessViewSchema = z.object({
  mode: z.literal('offline'), reason: offlineAccessReasonSchema, canWrite: z.boolean(),
  expiresAt: z.string().datetime(),
}).strict();
export type OfflineAccessView = z.infer<typeof offlineAccessViewSchema>;
export function offlineAccessView(claims: OfflineGrantClaims, clock: OfflineClock, bootstrapComplete: boolean): OfflineAccessView {
  const reason = clock.blocked ? 'clock_rollback' : clock.effectiveTimeMs >= claims.expiresAt * 1000 ? 'offline_expired' : !bootstrapComplete ? 'bootstrap_required' : 'ready';
  return { mode: 'offline', reason, canWrite: reason === 'ready' && claims.role === 'owner', expiresAt: new Date(claims.expiresAt * 1000).toISOString() };
}

export const offlineStoredEnrollmentSchema = z.object({
  grant: offlineGrantResponseSchema,
  config: authConfigResponseSchema,
}).strict();
export const offlineRegistryEntrySchema = z.object({
  scope: localWorkspaceScopeSchema, deviceId: uuidSchema,
  grantId: uuidSchema.nullable(), clock: offlineClockSchema.nullable(),
  locked: z.enum(['signed-out', 'revoked']).nullable(), summary: businessSummarySchema.nullable(),
}).strict();
export const offlineRegistrySchema = z.object({
  version: z.literal(1), active: localWorkspaceScopeSchema.nullable(),
  entries: z.array(offlineRegistryEntrySchema).max(1000), config: authConfigResponseSchema.nullable(),
}).strict();
export type OfflineRegistry = z.infer<typeof offlineRegistrySchema>;
