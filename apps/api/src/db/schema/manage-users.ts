import type { Role, UserActivity } from "@pos/contracts";
import { check, index, integer, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { businessId, createdAt, id, updatedAt } from "./_shared.ts";
import { businesses } from "./businesses.ts";

export const userInvitations = pgTable("user_invitations", {
  id: id(), businessId: businessId().references(() => businesses.id), membershipId: uuid("membership_id").notNull(),
  phone: varchar("phone", { length: 20 }).notNull(), displayName: text("display_name").notNull(), email: varchar("email", { length: 254 }),
  role: varchar("role", { length: 16 }).notNull().$type<Role>(),
  version: integer("version").notNull(), createdByUserId: uuid("created_by_user_id").notNull(),
  acceptedByUserId: uuid("accepted_by_user_id"), acceptedAt: timestamp("accepted_at", { withTimezone: true }),
  cancelledAt: timestamp("cancelled_at", { withTimezone: true }), expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(), updatedAt: updatedAt(),
}, t => [index("user_invitations_phone_idx").on(t.businessId, t.phone),
  check("user_invitations_version_positive", sql`${t.version} > 0`),
  check("user_invitations_not_owner", sql`${t.role} <> 'owner'`)]);

/** Immutable server-produced user-management events; no invitation secrets. */
export const userActivities = pgTable("user_activities", {
  id: id(), businessId: businessId().references(() => businesses.id),
  actorUserId: uuid("actor_user_id").notNull(), actorName: text("actor_name"), actorRole: varchar("actor_role", { length: 16 }).$type<Role>(),
  action: varchar("action", { length: 32 }).notNull().$type<UserActivity["action"]>(),
  targetId: uuid("target_id").notNull(), targetType: varchar("target_type", { length: 16 }).notNull().$type<UserActivity["targetType"]>(),
  targetName: text("target_name"), previousRole: varchar("previous_role", { length: 16 }).$type<Role>(), role: varchar("role", { length: 16 }).$type<Role>(),
  createdAt: createdAt(),
}, t => [index("user_activities_cursor_idx").on(t.businessId, t.createdAt, t.id)]);
