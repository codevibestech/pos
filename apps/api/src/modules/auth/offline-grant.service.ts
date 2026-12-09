import { and, eq } from 'drizzle-orm';
import { OFFLINE_GRANT_SECONDS, OFFLINE_POLICY_VERSION, offlineGrantRequestSchema, offlinePermissionsForRole } from '@pos/contracts';
import { env } from '../../env.ts';
import { withSystem } from '../../db/system.ts';
import { users, refreshTokens } from '../../db/schema/auth.ts';
import { businesses, devices } from '../../db/schema/businesses.ts';
import { selectBusiness } from '../../db/queries/auth.ts';
import { lockManagedBusiness, requireCurrentMember } from '../../db/queries/manage-users.ts';
import type { RequestContext } from '../../http/context.ts';
import { AppError } from '../../http/errors.ts';
import { hashRefreshToken } from './tokens.ts';
import { createOfflineSigner } from './offline-signing.ts';

const signer = createOfflineSigner(env.OFFLINE_GRANT_PRIVATE_KEY, env.OFFLINE_GRANT_PUBLIC_KEY);

export async function issueOfflineGrant(ctx: RequestContext, input: unknown) {
  const request = offlineGrantRequestSchema.parse(input);
  if (!signer) throw new AppError(503, 'offline_not_configured', 'Offline authorization is not configured on this server.');
  return withSystem(async tx => {
    // Same ordering as session rotation: actor lock, then selected-business lock.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, ctx.userId)).for('update');
    await selectBusiness(tx, ctx.businessId);
    await lockManagedBusiness(tx, ctx.businessId);
    const member = await requireCurrentMember(tx, ctx);
    if (member.sessionVersion !== ctx.membershipSessionVersion)
      throw new AppError(403, 'membership_revoked', 'Business access changed. Sign in again.');
    const [session] = await tx.select().from(refreshTokens).where(and(eq(refreshTokens.userId, ctx.userId), eq(refreshTokens.tokenHash, hashRefreshToken(request.refreshToken))));
    const now = new Date();
    if (!session || session.usedAt || session.revokedAt || session.expiresAt <= now ||
        session.businessId !== ctx.businessId || session.deviceId !== ctx.deviceId || session.membershipSessionVersion !== member.sessionVersion)
      throw new AppError(403, 'offline_session_invalid', 'Offline authorization requires the current live device session.');
    const [device] = await tx.select().from(devices).where(and(eq(devices.id, request.deviceId), eq(devices.businessId, ctx.businessId)));
    if (!device || device.id !== ctx.deviceId || device.platform !== 'windows')
      throw new AppError(403, 'offline_device_required', 'Enroll this Windows workspace device before requesting offline authorization.');
    const [business] = await tx.select({ name: businesses.name }).from(businesses).where(eq(businesses.id, ctx.businessId));
    const issuedAt = Math.floor(now.getTime() / 1000);
    return signer.issue({ version: 1, issuer: 'pos-api', audience: 'pos-offline', userId: ctx.userId, businessId: ctx.businessId,
      deviceId: device.id, businessName: business!.name, role: member.role, membershipSessionVersion: member.sessionVersion,
      permissions: offlinePermissionsForRole(member.role,request.financialVersion===1,request.staffVersion===1,request.quotationVersion===1,request.cashBankVersion===1),
      ...(request.financialVersion ? {financialVersion:1 as const,counterCode:device.counterCode}:{}), ...(request.staffVersion ? {staffVersion:1 as const}:{}), ...(request.quotationVersion ? {quotationVersion:1 as const}:{}), ...(request.cashBankVersion ? {cashBankVersion:1 as const}:{}), policyVersion: OFFLINE_POLICY_VERSION,
      issuedAt, expiresAt: issuedAt + OFFLINE_GRANT_SECONDS, nonce: request.nonce });
  });
}
