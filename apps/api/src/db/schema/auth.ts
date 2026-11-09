import type { Role } from "@pos/contracts";
import {
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { createdAt, id } from "./_shared.ts";

/**
 * SYSTEM TABLES — deliberately NOT tenant-scoped.
 *
 * Everything else in this schema carries business_id and is behind RLS. These
 * cannot be: a user exists before any business does, one user belongs to
 * several businesses, and the whole point of `memberships` is to be read
 * across businesses to answer "which shops can this person open?".
 *
 * Consequence: auth queries run through `withSystem`, not `withTenant`. That is
 * the auth entry point allowed to touch the database without a tenant
 * set, and it is why the auth tables live in their own file — so that adding
 * a tenant table here, without RLS, is an obviously wrong thing to do. Manage
 * Users accesses memberships inside withTenant with explicit business/actor
 * filters; invitation/audit tables live separately with FORCE RLS.
 */

export const users = pgTable(
  "users",
  {
    id: id(),
    /** E.164, e.g. +919876543210. The login identity — shopkeepers do not use email. */
    phone: varchar("phone", { length: 20 }).notNull(),
    name: text("name"),
    email: varchar("email", { length: 254 }),
    profileVersion: integer("profile_version").default(1).notNull(),
    profileUpdatedAt: timestamp("profile_updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    // Existing OTP accounts have no password; signup must not claim them.
    passwordHash: text("password_hash"),
    defaultBusinessId: uuid("default_business_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("users_phone_uq").on(t.phone)],
);

/** Which businesses a user may open, and as what. */
export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    userId: uuid("user_id").notNull(),
    businessId: uuid("business_id").notNull(),
    role: varchar("role", { length: 16 }).notNull().$type<Role>(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    sessionVersion: integer("session_version").default(1).notNull(),
    displayName: text("display_name"),
    email: varchar("email", { length: 254 }),
    version: integer("version").default(1).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("memberships_user_business_uq").on(t.userId, t.businessId),
    index("memberships_business_idx").on(t.businessId),
  ],
);

/**
 * A pending OTP. The code is stored HMAC-hashed, never in plaintext: a six-digit
 * code is trivially brute-forced from a plain hash if the database leaks, and
 * keying the hash with a server secret means the database alone is not enough.
 */
export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: id(),
    phone: varchar("phone", { length: 20 }).notNull(),
    codeHash: varchar("code_hash", { length: 64 }).notNull(),
    attempts: smallint("attempts").default(0).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("otp_phone_idx").on(t.phone, t.createdAt)],
);

/**
 * Long-lived, rotating, device-bound refresh tokens.
 *
 * Stored as a SHA-256 hash — the raw token is high-entropy random, so a plain
 * hash is enough and nothing reversible ever sits in the database.
 *
 * `familyId` groups a token and all its rotations. Presenting an already-rotated
 * token means it was stolen or replayed, so the entire family is revoked rather
 * than just that one token.
 */
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: id(),
    familyId: uuid("family_id").notNull(),
    userId: uuid("user_id").notNull(),
    // A real account session exists before the first business is created.
    businessId: uuid("business_id"),
    membershipSessionVersion: integer("membership_session_version").default(1).notNull(),
    deviceId: uuid("device_id"),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("refresh_token_hash_uq").on(t.tokenHash),
    index("refresh_family_idx").on(t.familyId),
    index("refresh_user_idx").on(t.userId),
  ],
);

/** Persistent per-phone budget for password login and development signup. */
export const passwordAttempts = pgTable("password_attempts", {
  phone: varchar("phone", { length: 20 }).primaryKey(),
  attempts: integer("attempts").default(1).notNull(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Account-scoped replay records. Every query must match the authenticated user. */
export const accountProfileMutations = pgTable(
  "account_profile_mutations",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    mutationId: uuid("mutation_id").notNull(),
    requestHash: text("request_hash").notNull(),
    response: jsonb("response").notNull(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.mutationId] })],
);
