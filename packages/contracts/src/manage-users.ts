import { z } from "zod";
import { emailSchema, phoneSchema, uuidSchema } from "./primitives.ts";
import { roleSchema, assignableRoleSchema } from "./roles.ts";

const timestamp = z.string().datetime({ offset: true });
const version = z.number().int().positive().max(2_147_483_647);
const name = z.string().trim().min(1).max(200);
const email = emailSchema;
export const INVITATION_TTL_SECONDS = 7 * 24 * 60 * 60;
export const memberSchema = z
  .object({
    id: uuidSchema,
    businessId: uuidSchema,
    userId: uuidSchema,
    phone: phoneSchema,
    displayName: name.nullable(),
    email: email.nullable(),
    role: roleSchema,
    status: z.enum(["active", "revoked"]),
    version,
    createdAt: timestamp,
    updatedAt: timestamp,
    revokedAt: timestamp.nullable(),
  })
  .strict();
export const memberResponseSchema = z.object({ member: memberSchema }).strict();
export const invitationSchema = z
  .object({
    id: uuidSchema,
    businessId: uuidSchema,
    membershipId: uuidSchema,
    phone: phoneSchema,
    displayName: name,
    email: email.nullable(),
    role: assignableRoleSchema,
    status: z.enum(["pending", "expired", "accepted", "cancelled"]),
    version,
    createdByUserId: uuidSchema,
    acceptedByUserId: uuidSchema.nullable(),
    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: timestamp,
    acceptedAt: timestamp.nullable(),
    cancelledAt: timestamp.nullable(),
  })
  .strict();
export const invitationResponseSchema = z.object({ invitation: invitationSchema }).strict();
// The bearer token is returned only to the owner creating/rotating an invitation.
export const invitationDeliveryResponseSchema = invitationResponseSchema
  .extend({
    delivery: z.object({ mode: z.literal("manual"), token: z.string().min(64).max(512) }).strict(),
  })
  .strict();
export const memberMutationSchema = z
  .object({ mutationId: uuidSchema, baseVersion: version })
  .strict();
export const createUserInvitationSchema = z
  .object({
    id: uuidSchema,
    membershipId: uuidSchema,
    mutationId: uuidSchema,
    phone: phoneSchema,
    displayName: name,
    email: email.nullable().default(null),
    role: assignableRoleSchema,
  })
  .strict();
export const patchMemberSchema = memberMutationSchema
  .extend({
    changes: z
      .object({
        role: assignableRoleSchema.optional(),
        displayName: name.optional(),
        email: email.nullable().optional(),
      })
      .strict()
      .refine((value) => Object.keys(value).length > 0, "Provide at least one change"),
  })
  .strict();
export const acceptUserInvitationSchema = z
  .object({ mutationId: uuidSchema, token: z.string().min(64).max(512) })
  .strict();
export const acceptUserInvitationResponseSchema = z
  .object({ invitation: invitationSchema, member: memberSchema })
  .strict();

const page = z.coerce.number().int().min(1).max(1_000_000).default(1);
const pageSize = z.coerce.number().int().min(1).max(100).default(25);
export const membersQuerySchema = z
  .object({
    search: z.string().trim().max(100).optional(),
    status: z.enum(["active", "revoked", "all"]).default("active"),
    role: roleSchema.optional(),
    sortBy: z.enum(["name", "createdAt"]).default("name"),
    sortOrder: z.enum(["asc", "desc"]).default("asc"),
    page,
    pageSize,
  })
  .strict();
export const invitationsQuerySchema = z
  .object({
    status: z.enum(["pending", "expired", "accepted", "cancelled", "all"]).default("pending"),
    page,
    pageSize,
  })
  .strict();
const pagination = {
  totalCount: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
};
export const membersResponseSchema = z
  .object({ members: z.array(memberSchema), ...pagination })
  .strict();
export const invitationsResponseSchema = z
  .object({ invitations: z.array(invitationSchema), ...pagination })
  .strict();
export const userManagementSummarySchema = z
  .object({
    activeMembers: z.number().int().nonnegative(),
    pendingInvitations: z.number().int().nonnegative(),
    seats: z
      .object({ enforced: z.literal(false), limit: z.null(), source: z.literal("unconfigured") })
      .strict(),
    capabilities: z
      .object({
        manualInvitations: z.literal(true),
        automaticDelivery: z.literal(false),
        granularPermissions: z.literal(false),
        caReportDelivery: z.literal(false),
      })
      .strict(),
  })
  .strict();
export const userRolesResponseSchema = z
  .object({
    roles: z.array(
      z
        .object({ id: roleSchema, label: z.string(), assignable: z.boolean(), legacy: z.boolean() })
        .strict(),
    ),
    permissionEnforcement: z.literal("owner-only-user-management"),
  })
  .strict();
export const USER_ACTIVITY_ACTIONS = [
  "invitation.created",
  "invitation.resent",
  "invitation.cancelled",
  "invitation.accepted",
  "member.updated",
  "member.revoked",
] as const;
export const userActivityActionSchema = z.enum(USER_ACTIVITY_ACTIONS);
export const userActivitySchema = z
  .object({
    id: uuidSchema,
    businessId: uuidSchema,
    actorUserId: uuidSchema,
    actorName: z.string().nullable(),
    actorRole: roleSchema.nullable(),
    action: userActivityActionSchema,
    targetId: uuidSchema,
    targetType: z.enum(["invitation", "member"]),
    targetName: z.string().nullable(),
    previousRole: roleSchema.nullable(),
    role: roleSchema.nullable(),
    createdAt: timestamp,
  })
  .strict();
export const userActivityFiltersSchema = z
  .object({
    from: timestamp.optional(),
    to: timestamp.optional(),
    actorUserId: uuidSchema.optional(),
    action: userActivityActionSchema.optional(),
  })
  .strict();
export const userActivitiesQuerySchema = userActivityFiltersSchema
  .extend({ page, pageSize })
  .strict();
export function validUserActivityRange(query: z.infer<typeof userActivityFiltersSchema>): boolean {
  return !query.from || !query.to || Date.parse(query.from) < Date.parse(query.to);
}
export const userActivitiesResponseSchema = z
  .object({ activities: z.array(userActivitySchema), ...pagination })
  .strict();
export const userActivityStatsResponseSchema = z
  .object({ totalCount: z.number().int().nonnegative() })
  .strict();
export const memberIdParamsSchema = z.object({ id: uuidSchema });
export type Member = z.infer<typeof memberSchema>;
export type UserInvitation = z.infer<typeof invitationSchema>;
export type CreateUserInvitationInput = z.input<typeof createUserInvitationSchema>;
export type PatchMemberInput = z.infer<typeof patchMemberSchema>;
export type MemberMutationInput = z.infer<typeof memberMutationSchema>;
export type AcceptUserInvitationInput = z.infer<typeof acceptUserInvitationSchema>;
export type MembersQuery = z.input<typeof membersQuerySchema>;
export type InvitationsQuery = z.input<typeof invitationsQuerySchema>;
export type UserActivitiesQuery = z.input<typeof userActivitiesQuerySchema>;
export type UserActivityFilters = z.input<typeof userActivityFiltersSchema>;
export type UserActivity = z.infer<typeof userActivitySchema>;
