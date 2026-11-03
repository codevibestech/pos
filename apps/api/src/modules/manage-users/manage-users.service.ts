import {
  acceptUserInvitationResponseSchema,
  acceptUserInvitationSchema,
  createUserInvitationSchema,
  invitationResponseSchema,
  invitationDeliveryResponseSchema,
  invitationSchema,
  invitationsQuerySchema,
  invitationsResponseSchema,
  INVITATION_TTL_SECONDS,
  memberMutationSchema,
  memberResponseSchema,
  memberSchema,
  membersQuerySchema,
  membersResponseSchema,
  patchMemberSchema,
  USER_ROLE_CATALOG,
  userRolesResponseSchema,
  userManagementSummarySchema,
  userActivitiesQuerySchema,
  userActivityFiltersSchema,
  userActivitiesResponseSchema,
  userActivityStatsResponseSchema,
  userActivitySchema,
  validUserActivityRange,
  type AcceptUserInvitationInput,
  type AccountContext,
  type CreateUserInvitationInput,
  type Member,
  type MemberMutationInput,
  type PatchMemberInput,
  type UserActivity,
  type UserInvitation,
} from "@pos/contracts";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  isNull,
  lt,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { mutationRequestHash } from "../../db/mutations.ts";
import {
  activeMembership,
  lockManagedBusiness,
  memberWithIdentity,
  requireCurrentMember,
} from "../../db/queries/manage-users.ts";
import { memberships, refreshTokens, users } from "../../db/schema/auth.ts";
import {
  userActivities,
  userInvitations,
} from "../../db/schema/manage-users.ts";
import { appliedMutations } from "../../db/schema/sync.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { withTenant } from "../../db/tenant.ts";
import type { RequestContext } from "../../http/context.ts";
import { AppError, badRequest, conflict, notFound } from "../../http/errors.ts";
import {
  invitationToken,
  verifyInvitationToken,
} from "../auth/invitation-tokens.ts";

type StoredInvitation = typeof userInvitations.$inferSelect;
function invitationFor(row: StoredInvitation): UserInvitation {
  return invitationSchema.parse({
    ...row,
    status: row.acceptedAt
      ? "accepted"
      : row.cancelledAt
        ? "cancelled"
        : row.expiresAt <= new Date()
          ? "expired"
          : "pending",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  });
}
function memberFor(
  row: Awaited<ReturnType<typeof memberWithIdentity>>,
): Member {
  const m = row.member;
  return memberSchema.parse({
    id: m.id,
    businessId: m.businessId,
    userId: m.userId,
    phone: row.phone,
    displayName: m.displayName ?? row.name,
    email: m.email,
    role: m.role,
    status: m.revokedAt ? "revoked" : "active",
    version: m.version,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
    revokedAt: m.revokedAt?.toISOString() ?? null,
  });
}
async function readInvitation(tx: Tx, businessId: string, id: string) {
  const [row] = await tx
    .select()
    .from(userInvitations)
    .where(
      and(
        eq(userInvitations.businessId, businessId),
        eq(userInvitations.id, id),
      ),
    );
  if (!row) throw notFound("Invitation not found");
  return row;
}
const requestVersion = (current: number, base: number) => {
  if (current !== base || current >= 2_147_483_647)
    throw conflict("Record changed; read its current version before retrying");
};
const ownRead = <T>(ctx: RequestContext, fn: (tx: Tx) => Promise<T>) =>
  withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    await requireCurrentMember(tx, ctx, true);
    return fn(tx);
  });

export const userRoles = (ctx: RequestContext) =>
  ownRead(ctx, async () =>
    userRolesResponseSchema.parse({
      roles: USER_ROLE_CATALOG,
      permissionEnforcement: "owner-only-user-management",
    }),
  );
export const currentMember = (ctx: RequestContext) =>
  withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId, false);
    const member = await requireCurrentMember(tx, ctx);
    return memberResponseSchema.parse({
      member: memberFor(
        await memberWithIdentity(tx, ctx.businessId, member.id),
      ),
    });
  });
export const getMember = (ctx: RequestContext, id: string) =>
  ownRead(ctx, async (tx) =>
    memberResponseSchema.parse({
      member: memberFor(await memberWithIdentity(tx, ctx.businessId, id)),
    }),
  );

export function listMembers(ctx: RequestContext, input: unknown) {
  const query = membersQuerySchema.parse(input);
  return ownRead(ctx, async (tx) => {
    // Escape SQL wildcard characters so search is a literal substring.
    const pattern = query.search
      ? `%${query.search.replace(/[\\%_]/g, "\\$&")}%`
      : undefined;
    const where = and(
      eq(memberships.businessId, ctx.businessId),
      query.status === "all"
        ? undefined
        : query.status === "active"
          ? isNull(memberships.revokedAt)
          : sql`${memberships.revokedAt} is not null`,
      query.role ? eq(memberships.role, query.role) : undefined,
      pattern
        ? or(
            ilike(memberships.displayName, pattern),
            ilike(users.name, pattern),
            ilike(users.phone, pattern),
          )
        : undefined,
    );
    const [total] = await tx
      .select({ n: count() })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(where);
    const direction = query.sortOrder === "asc" ? asc : desc;
    const rows = await tx
      .select({ member: memberships, phone: users.phone, name: users.name })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(where)
      .orderBy(
        direction(
          query.sortBy === "name"
            ? sql`lower(coalesce(${memberships.displayName}, ${users.name}, ${users.phone}))`
            : memberships.createdAt,
        ),
        direction(memberships.id),
      )
      .offset((query.page - 1) * query.pageSize)
      .limit(query.pageSize);
    return membersResponseSchema.parse({
      members: rows.map(memberFor),
      totalCount: total!.n,
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}
function invitationStatusFilter(status: string) {
  const open = and(
    isNull(userInvitations.acceptedAt),
    isNull(userInvitations.cancelledAt),
  );
  const now = new Date();
  return status === "all"
    ? undefined
    : status === "pending"
      ? and(open, gte(userInvitations.expiresAt, now))
      : status === "expired"
        ? and(open, lt(userInvitations.expiresAt, now))
        : status === "accepted"
          ? sql`${userInvitations.acceptedAt} is not null`
          : sql`${userInvitations.cancelledAt} is not null`;
}
export function listInvitations(ctx: RequestContext, input: unknown) {
  const query = invitationsQuerySchema.parse(input);
  return ownRead(ctx, async (tx) => {
    const where = and(
      eq(userInvitations.businessId, ctx.businessId),
      invitationStatusFilter(query.status),
    );
    const [total] = await tx
      .select({ n: count() })
      .from(userInvitations)
      .where(where);
    const rows = await tx
      .select()
      .from(userInvitations)
      .where(where)
      .orderBy(desc(userInvitations.createdAt), desc(userInvitations.id))
      .offset((query.page - 1) * query.pageSize)
      .limit(query.pageSize);
    return invitationsResponseSchema.parse({
      invitations: rows.map(invitationFor),
      totalCount: total!.n,
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}
export const userSummary = (ctx: RequestContext) =>
  ownRead(ctx, async (tx) => {
    const [active] = await tx
      .select({ n: count() })
      .from(memberships)
      .where(
        and(
          eq(memberships.businessId, ctx.businessId),
          isNull(memberships.revokedAt),
        ),
      );
    const [pending] = await tx
      .select({ n: count() })
      .from(userInvitations)
      .where(
        and(
          eq(userInvitations.businessId, ctx.businessId),
          invitationStatusFilter("pending"),
        ),
      );
    return userManagementSummarySchema.parse({
      activeMembers: active!.n,
      pendingInvitations: pending!.n,
      seats: { enforced: false, limit: null, source: "unconfigured" },
      capabilities: {
        manualInvitations: true,
        automaticDelivery: false,
        granularPermissions: false,
        caReportDelivery: false,
      },
    });
  });

type WriteResult<T> = {
  response: T;
  entity: "member" | "user-invitation";
  id: string;
  version: number;
  payload: unknown;
  activity: Pick<
    UserActivity,
    | "action"
    | "targetId"
    | "targetType"
    | "targetName"
    | "previousRole"
    | "role"
  >;
};
/** Business lock serializes transitions, actor recheck and replay. Never persist bearer tokens. */
async function mutate<T>(
  ctx: RequestContext,
  operation: string,
  mutationId: string,
  input: unknown,
  responseSchema: z.ZodType<T>,
  write: (tx: Tx) => Promise<WriteResult<T>>,
  owner = true,
) {
  const requestHash = mutationRequestHash({ operation, input });
  return withTenant(ctx.businessId, async (tx) => {
    await lockManagedBusiness(tx, ctx.businessId);
    if (owner) await requireCurrentMember(tx, ctx, true);
    const [existing] = await tx
      .select()
      .from(appliedMutations)
      .where(
        and(
          eq(appliedMutations.businessId, ctx.businessId),
          eq(appliedMutations.mutationId, mutationId),
        ),
      );
    if (existing) {
      const stored = z
        .object({
          operation: z.string(),
          actorId: z.string(),
          requestHash: z.string(),
          response: responseSchema,
        })
        .safeParse(existing.result);
      if (
        !stored.success ||
        stored.data.actorId !== ctx.userId ||
        stored.data.operation !== operation ||
        stored.data.requestHash !== requestHash
      )
        throw conflict("Mutation ID already used for another actor or request");
      // Acceptance replays cannot revive access that was subsequently revoked.
      if (!owner) {
        const member = await activeMembership(tx, ctx.businessId, ctx.userId);
        if (!member)
          throw new AppError(
            403,
            "forbidden",
            "Business membership is revoked",
          );
      }
      return stored.data.response as T;
    }
    const result = await write(tx);
    const response = responseSchema.parse(result.response);
    const [recorded] = await tx
      .insert(appliedMutations)
      .values({
        mutationId,
        businessId: ctx.businessId,
        result: { operation, actorId: ctx.userId, requestHash, response },
      })
      .onConflictDoNothing()
      .returning({ id: appliedMutations.mutationId });
    if (!recorded) throw conflict("Mutation ID is unavailable; use a new ID");
    const [actor] = await tx
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, ctx.userId));
    const actorMembership = await activeMembership(
      tx,
      ctx.businessId,
      ctx.userId,
    );
    const activity = userActivitySchema.parse({
      id: mutationId,
      businessId: ctx.businessId,
      actorUserId: ctx.userId,
      actorName: actor?.name ?? null,
      actorRole: actorMembership?.role ?? null,
      ...result.activity,
      createdAt: new Date().toISOString(),
    });
    await tx
      .insert(userActivities)
      .values({ ...activity, createdAt: new Date(activity.createdAt) });
    // Only invalidation data is synced until the role-specific visibility layer exists.
    // Member phone/email, invitation metadata/tokens and activity history never enter the common feed.
    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      entity: result.entity,
      entityId: result.id,
      op: "update",
      version: result.version,
      payload: result.payload,
      deviceId: ctx.deviceId,
    });
    await appendSyncLog(tx, {
      businessId: ctx.businessId,
      entity: "user-activity",
      entityId: activity.id,
      op: "create",
      version: 1,
      payload: { id: activity.id },
      deviceId: ctx.deviceId,
    });
    return response;
  });
}
function invitationWrite(
  invitation: UserInvitation,
  action: "invitation.created" | "invitation.resent" | "invitation.cancelled",
) {
  return {
    response: { invitation },
    entity: "user-invitation" as const,
    id: invitation.id,
    version: invitation.version,
    payload: { id: invitation.id, version: invitation.version },
    activity: {
      action,
      targetId: invitation.id,
      targetType: "invitation" as const,
      targetName: invitation.displayName,
      previousRole: null,
      role: invitation.role,
    },
  };
}
function withDelivery(response: z.infer<typeof invitationResponseSchema>) {
  return invitationDeliveryResponseSchema.parse({
    ...response,
    delivery: {
      mode: "manual",
      token: invitationToken(
        response.invitation.businessId,
        response.invitation.id,
        response.invitation.version,
      ),
    },
  });
}
export async function createInvitation(
  ctx: RequestContext,
  input: CreateUserInvitationInput,
) {
  const parsed = createUserInvitationSchema.parse(input);
  const response = await mutate(
    ctx,
    "users.invite.v1",
    parsed.mutationId,
    parsed,
    invitationResponseSchema,
    async (tx) => {
      const [active] = await tx
        .select({ id: memberships.id })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.businessId, ctx.businessId),
            eq(users.phone, parsed.phone),
            isNull(memberships.revokedAt),
          ),
        );
      if (active) throw conflict("This phone already has an active membership");
      const [pending] = await tx
        .select({ id: userInvitations.id })
        .from(userInvitations)
        .where(
          and(
            eq(userInvitations.businessId, ctx.businessId),
            eq(userInvitations.phone, parsed.phone),
            invitationStatusFilter("pending"),
          ),
        );
      if (pending)
        throw conflict("A pending invitation already exists for this phone");
      const [row] = await tx
        .insert(userInvitations)
        .values({
          id: parsed.id,
          membershipId: parsed.membershipId,
          phone: parsed.phone,
          displayName: parsed.displayName,
          email: parsed.email,
          role: parsed.role,
          businessId: ctx.businessId,
          version: 1,
          createdByUserId: ctx.userId,
          expiresAt: new Date(Date.now() + INVITATION_TTL_SECONDS * 1000),
        })
        .onConflictDoNothing()
        .returning();
      if (!row) throw conflict("Invitation ID unavailable; use a new ID");
      return invitationWrite(invitationFor(row), "invitation.created");
    },
  );
  return withDelivery(response);
}
export async function changeInvitation(
  ctx: RequestContext,
  id: string,
  input: MemberMutationInput,
  resend: boolean,
) {
  const parsed = memberMutationSchema.parse(input);
  const response = await mutate(
    ctx,
    resend ? "users.resend.v1" : "users.cancel.v1",
    parsed.mutationId,
    { id, ...parsed },
    invitationResponseSchema,
    async (tx) => {
      const row = await readInvitation(tx, ctx.businessId, id);
      requestVersion(row.version, parsed.baseVersion);
      if (row.acceptedAt || row.cancelledAt)
        throw conflict("Invitation has already been accepted or cancelled");
      if (resend) {
        const [other] = await tx
          .select({ id: userInvitations.id })
          .from(userInvitations)
          .where(
            and(
              eq(userInvitations.businessId, ctx.businessId),
              eq(userInvitations.phone, row.phone),
              invitationStatusFilter("pending"),
              sql`${userInvitations.id} <> ${id}`,
            ),
          );
        if (other)
          throw conflict(
            "Another pending invitation exists; cancel it before reissuing this one",
          );
      }
      const now = new Date();
      const [updated] = await tx
        .update(userInvitations)
        .set({
          version: row.version + 1,
          updatedAt: now,
          ...(resend
            ? {
                expiresAt: new Date(
                  now.getTime() + INVITATION_TTL_SECONDS * 1000,
                ),
              }
            : { cancelledAt: now }),
        })
        .where(
          and(
            eq(userInvitations.businessId, ctx.businessId),
            eq(userInvitations.id, id),
          ),
        )
        .returning();
      return invitationWrite(
        invitationFor(updated!),
        resend ? "invitation.resent" : "invitation.cancelled",
      );
    },
  );
  return resend ? withDelivery(response) : response;
}
export function patchMember(
  ctx: RequestContext,
  id: string,
  input: PatchMemberInput,
) {
  const parsed = patchMemberSchema.parse(input);
  return mutate(
    ctx,
    "users.patch.v1",
    parsed.mutationId,
    { id, ...parsed },
    memberResponseSchema,
    async (tx) => {
      const old = memberFor(await memberWithIdentity(tx, ctx.businessId, id));
      requestVersion(old.version, parsed.baseVersion);
      if (old.role === "owner")
        throw conflict(
          "Owner memberships cannot be edited through Manage Users",
        );
      if (old.status !== "active")
        throw conflict("Invite the removed user again before editing");
      await tx
        .update(memberships)
        .set({
          ...parsed.changes,
          version: old.version + 1,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(memberships.businessId, ctx.businessId),
            eq(memberships.id, id),
          ),
        );
      const member = memberFor(
        await memberWithIdentity(tx, ctx.businessId, id),
      );
      return memberWrite(member, old.role, "member.updated");
    },
  );
}
function memberWrite(
  member: Member,
  previousRole: Member["role"] | null,
  action: "member.updated" | "member.revoked",
) {
  return {
    response: { member },
    entity: "member" as const,
    id: member.id,
    version: member.version,
    payload: { id: member.id, version: member.version },
    activity: {
      action,
      targetId: member.id,
      targetType: "member" as const,
      targetName: member.displayName,
      previousRole,
      role: member.role,
    },
  };
}
export function revokeMember(
  ctx: RequestContext,
  id: string,
  input: MemberMutationInput,
) {
  const parsed = memberMutationSchema.parse(input);
  return mutate(
    ctx,
    "users.revoke.v1",
    parsed.mutationId,
    { id, ...parsed },
    memberResponseSchema,
    async (tx) => {
      const old = memberFor(await memberWithIdentity(tx, ctx.businessId, id));
      requestVersion(old.version, parsed.baseVersion);
      if (old.role === "owner" || old.userId === ctx.userId)
        throw conflict(
          "Owner/self removal is not supported through Manage Users",
        );
      if (old.status !== "active") throw conflict("Member is already revoked");
      const identity = await memberWithIdentity(tx, ctx.businessId, id);
      if (identity.member.sessionVersion >= 2_147_483_647)
        throw conflict("Membership session limit reached");
      const now = new Date();
      await tx
        .update(memberships)
        .set({
          revokedAt: now,
          updatedAt: now,
          version: old.version + 1,
          sessionVersion: sql`${memberships.sessionVersion} + 1`,
        })
        .where(
          and(
            eq(memberships.businessId, ctx.businessId),
            eq(memberships.id, id),
          ),
        );
      await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.businessId, ctx.businessId),
            eq(refreshTokens.userId, old.userId),
            isNull(refreshTokens.revokedAt),
          ),
        );
      return memberWrite(
        memberFor(await memberWithIdentity(tx, ctx.businessId, id)),
        old.role,
        "member.revoked",
      );
    },
  );
}

/** An invitation is consent to join, never authority to reset/claim an account. */
export async function acceptInvitation(
  account: AccountContext,
  id: string,
  input: AcceptUserInvitationInput,
) {
  const parsed = acceptUserInvitationSchema.parse(input);
  const capability = verifyInvitationToken(parsed.token, id);
  const ctx: RequestContext = {
    businessId: capability.businessId,
    userId: account.userId,
    role: "staff",
    deviceId: null,
  };
  // Hash the capability for replay comparison; raw token is never retained.
  return mutate(
    ctx,
    "users.accept.v1",
    parsed.mutationId,
    { id, tokenHash: mutationRequestHash(parsed.token) },
    acceptUserInvitationResponseSchema,
    async (tx) => {
      const invitation = await readInvitation(tx, ctx.businessId, id);
      requestVersion(invitation.version, capability.version);
      if (
        invitation.version !== capability.version ||
        invitation.acceptedAt ||
        invitation.cancelledAt ||
        invitation.expiresAt <= new Date()
      )
        throw conflict("Invitation is expired, rotated or already used");
      const [user] = await tx
        .select({ phone: users.phone })
        .from(users)
        .where(eq(users.id, account.userId));
      if (!user || user.phone !== invitation.phone)
        throw new AppError(
          403,
          "invitation_identity_mismatch",
          "Sign in with the invited phone account",
        );
      const [prior] = await tx
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.businessId, ctx.businessId),
            eq(memberships.userId, account.userId),
          ),
        );
      if (prior && !prior.revokedAt)
        throw conflict("Account is already an active member");
      if (prior?.role === "owner")
        throw conflict("Ownership recovery needs a separate workflow");
      if (prior && prior.version >= 2_147_483_647)
        throw conflict("Membership version limit reached");
      const now = new Date();
      const changes = {
        role: invitation.role,
        displayName: invitation.displayName,
        email: invitation.email,
        revokedAt: null,
        updatedAt: now,
      };
      let membershipId = invitation.membershipId;
      if (prior) {
        membershipId = prior.id;
        await tx
          .update(memberships)
          .set({ ...changes, version: prior.version + 1 })
          .where(
            and(
              eq(memberships.businessId, ctx.businessId),
              eq(memberships.id, prior.id),
            ),
          );
      } else {
        const [inserted] = await tx
          .insert(memberships)
          .values({
            id: membershipId,
            userId: account.userId,
            businessId: ctx.businessId,
            version: 1,
            ...changes,
          })
          .onConflictDoNothing()
          .returning({ id: memberships.id });
        if (!inserted)
          throw conflict(
            "Membership ID unavailable; ask the owner for a new invitation",
          );
      }
      const [accepted] = await tx
        .update(userInvitations)
        .set({
          acceptedAt: now,
          acceptedByUserId: account.userId,
          membershipId,
          updatedAt: now,
          version: invitation.version + 1,
        })
        .where(
          and(
            eq(userInvitations.businessId, ctx.businessId),
            eq(userInvitations.id, id),
          ),
        )
        .returning();
      const member = memberFor(
        await memberWithIdentity(tx, ctx.businessId, membershipId),
      );
      // Publish both membership and invitation invalidation in the same transaction.
      await appendSyncLog(tx, {
        businessId: ctx.businessId,
        entity: "user-invitation",
        entityId: id,
        op: "update",
        version: accepted!.version,
        payload: { id, version: accepted!.version },
      });
      return {
        response: { invitation: invitationFor(accepted!), member },
        entity: "member",
        id: member.id,
        version: member.version,
        payload: { id: member.id, version: member.version },
        activity: {
          action: "invitation.accepted",
          targetId: member.id,
          targetType: "member",
          targetName: member.displayName,
          previousRole: prior?.role ?? null,
          role: member.role,
        },
      };
    },
    false,
  );
}
function activityWhere(
  businessId: string,
  query: z.infer<typeof userActivityFiltersSchema>,
) {
  if (!validUserActivityRange(query))
    throw badRequest("from must be earlier than to");
  return and(
    eq(userActivities.businessId, businessId),
    query.actorUserId
      ? eq(userActivities.actorUserId, query.actorUserId)
      : undefined,
    query.action ? eq(userActivities.action, query.action) : undefined,
    query.from
      ? gte(userActivities.createdAt, new Date(query.from))
      : undefined,
    query.to ? lt(userActivities.createdAt, new Date(query.to)) : undefined,
  );
}
export function listActivities(ctx: RequestContext, input: unknown) {
  const query = userActivitiesQuerySchema.parse(input);
  return ownRead(ctx, async (tx) => {
    const where = activityWhere(ctx.businessId, query);
    const [total] = await tx
      .select({ n: count() })
      .from(userActivities)
      .where(where);
    const rows = await tx
      .select()
      .from(userActivities)
      .where(where)
      .orderBy(desc(userActivities.createdAt), desc(userActivities.id))
      .offset((query.page - 1) * query.pageSize)
      .limit(query.pageSize);
    return userActivitiesResponseSchema.parse({
      activities: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
      })),
      totalCount: total!.n,
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}
export function activityStats(ctx: RequestContext, input: unknown) {
  const query = userActivityFiltersSchema.parse(input);
  return ownRead(ctx, async (tx) => {
    const [total] = await tx
      .select({ n: count() })
      .from(userActivities)
      .where(activityWhere(ctx.businessId, query));
    return userActivityStatsResponseSchema.parse({ totalCount: total!.n });
  });
}
