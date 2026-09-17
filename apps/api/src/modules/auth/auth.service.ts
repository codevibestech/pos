import { and, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";

import { withSystem } from "../../db/system.ts";
import { businesses, devices } from "../../db/schema/businesses.ts";
import { memberships, otpChallenges, refreshTokens, users, type Role } from "../../db/schema/auth.ts";
import { AppError, badRequest, unauthorized } from "../../http/errors.ts";
import {
  OTP_MAX_ATTEMPTS,
  OTP_MAX_PER_WINDOW,
  OTP_TTL_SECONDS,
  OTP_WINDOW_SECONDS,
  deliverOtp,
  generateOtp,
} from "./otp.ts";
import {
  ACCESS_TTL_SECONDS,
  generateRefreshToken,
  hashOtp,
  hashRefreshToken,
  refreshExpiryFrom,
  safeEqualHex,
  signAccessToken,
} from "./tokens.ts";

const tooManyRequests = (m: string) => new AppError(429, "too_many_requests", m);

export interface BusinessSummary {
  id: string;
  name: string;
  role: Role;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  businessId: string | null;
  businesses: BusinessSummary[];
}

/* ------------------------------------------------------------------ */
/* Step 1: request a code                                              */
/* ------------------------------------------------------------------ */

/**
 * Always resolves the same way whether or not the phone is known.
 *
 * Returning "no such user" here would turn this endpoint into a way to test
 * which phone numbers are registered.
 */
export async function requestOtp(phone: string): Promise<void> {
  const code = generateOtp();

  await withSystem(async (tx) => {
    const windowStart = new Date(Date.now() - OTP_WINDOW_SECONDS * 1000);
    const [recent] = await tx
      .select({ n: count() })
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, phone), gt(otpChallenges.createdAt, windowStart)));

    // ponytail: rate limit counted in Postgres. Fine at this scale; move to
    // Redis if OTP traffic ever makes this query hot.
    if ((recent?.n ?? 0) >= OTP_MAX_PER_WINDOW) {
      throw tooManyRequests("Too many codes requested. Try again in a few minutes.");
    }

    // Supersede any code still outstanding for this phone.
    await tx
      .update(otpChallenges)
      .set({ consumedAt: new Date() })
      .where(and(eq(otpChallenges.phone, phone), isNull(otpChallenges.consumedAt)));

    await tx.insert(otpChallenges).values({
      id: uuidv7(),
      phone,
      codeHash: hashOtp(phone, code),
      expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
    });
  });

  await deliverOtp(phone, code);
}

/* ------------------------------------------------------------------ */
/* Step 2: verify, and become a session                                */
/* ------------------------------------------------------------------ */

export async function verifyOtp(input: {
  phone: string;
  code: string;
  deviceId?: string | undefined;
  deviceLabel?: string | undefined;
  platform?: string | undefined;
}): Promise<Session> {
  return withSystem(async (tx) => {
    const [challenge] = await tx
      .select()
      .from(otpChallenges)
      .where(and(eq(otpChallenges.phone, input.phone), isNull(otpChallenges.consumedAt)))
      .orderBy(desc(otpChallenges.createdAt))
      .limit(1);

    if (!challenge || challenge.expiresAt < new Date()) {
      throw unauthorized("Code expired. Request a new one.");
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw unauthorized("Too many incorrect attempts. Request a new code.");
    }

    if (!safeEqualHex(challenge.codeHash, hashOtp(input.phone, input.code))) {
      // Count the failure before returning, so guessing is bounded.
      await tx
        .update(otpChallenges)
        .set({ attempts: sql`${otpChallenges.attempts} + 1` })
        .where(eq(otpChallenges.id, challenge.id));
      throw unauthorized("Incorrect code");
    }

    await tx
      .update(otpChallenges)
      .set({ consumedAt: new Date() })
      .where(eq(otpChallenges.id, challenge.id));

    // First sign-in creates the user. There is no separate signup.
    let [user] = await tx.select().from(users).where(eq(users.phone, input.phone));
    if (!user) {
      [user] = await tx
        .insert(users)
        .values({ id: uuidv7(), phone: input.phone })
        .returning();
    }
    if (!user) throw new Error("failed to create user");

    const owned = await listBusinesses(tx, user.id);

    // A brand-new user has no business yet. They get a token with no tenant and
    // must call POST /auth/businesses before anything else will work.
    if (owned.length === 0) {
      return {
        accessToken: "",
        refreshToken: "",
        expiresIn: 0,
        businessId: null,
        businesses: [],
      };
    }

    const active = owned[0]!;
    const deviceId = await ensureDevice(tx, active.id, input);

    return issueSession(tx, {
      userId: user.id,
      businessId: active.id,
      role: active.role,
      deviceId,
      businesses: owned,
    });
  });
}

/* ------------------------------------------------------------------ */
/* Refresh, with rotation and theft detection                          */
/* ------------------------------------------------------------------ */

/**
 * Exchanges a refresh token for a new pair, and invalidates the old one.
 *
 * If a token that has ALREADY been rotated is presented, it was captured and
 * replayed — the legitimate device has long since exchanged it. There is no way
 * to tell attacker from victim, so the whole family is revoked and both are
 * forced to sign in again.
 */
export async function refresh(rawToken: string, switchTo?: string): Promise<Session> {
  return withSystem(async (tx) => {
    const tokenHash = hashRefreshToken(rawToken);
    const [existing] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash));

    if (!existing) throw unauthorized("Invalid refresh token");

    if (existing.usedAt || existing.revokedAt) {
      await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.familyId, existing.familyId), isNull(refreshTokens.revokedAt)));
      throw unauthorized("Refresh token reused. All sessions for this device were revoked.");
    }

    if (existing.expiresAt < new Date()) throw unauthorized("Refresh token expired");

    const owned = await listBusinesses(tx, existing.userId);
    const targetId = switchTo ?? existing.businessId;
    const target = owned.find((b) => b.id === targetId);

    // Membership is re-checked on every refresh, so removing someone from a
    // business takes effect within one access-token lifetime rather than 90 days.
    if (!target) throw unauthorized("No longer a member of that business");

    await tx
      .update(refreshTokens)
      .set({ usedAt: new Date() })
      .where(eq(refreshTokens.id, existing.id));

    return issueSession(tx, {
      userId: existing.userId,
      businessId: target.id,
      role: target.role,
      deviceId: existing.deviceId,
      businesses: owned,
      familyId: existing.familyId,
    });
  });
}

export async function logout(rawToken: string): Promise<void> {
  await withSystem(async (tx) => {
    const [existing] = await tx
      .select({ familyId: refreshTokens.familyId })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hashRefreshToken(rawToken)));

    if (!existing) return; // already gone; nothing to say about it
    await tx
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.familyId, existing.familyId));
  });
}

/* ------------------------------------------------------------------ */
/* Creating the first business                                         */
/* ------------------------------------------------------------------ */

/**
 * The one write that cannot run inside withTenant: the tenant does not exist
 * until this row does. It sets app.business_id to the id being created so the
 * RLS WITH CHECK on `businesses` is satisfied.
 */
export async function createBusiness(
  userId: string,
  input: { id: string; name: string; stateCode: number; gstin?: string | undefined },
): Promise<BusinessSummary> {
  return withSystem(async (tx) => {
    await tx.execute(sql`select set_config('app.business_id', ${input.id}, true)`);

    const [created] = await tx
      .insert(businesses)
      .values({
        id: input.id,
        name: input.name,
        stateCode: input.stateCode,
        gstin: input.gstin ?? null,
      })
      .returning();

    if (!created) throw badRequest("Business already exists");

    await tx.insert(memberships).values({
      id: uuidv7(),
      userId,
      businessId: created.id,
      role: "owner",
    });

    return { id: created.id, name: created.name, role: "owner" };
  });
}

/* ------------------------------------------------------------------ */
/* Internals                                                           */
/* ------------------------------------------------------------------ */

type Tx = Parameters<Parameters<typeof withSystem>[0]>[0];

async function listBusinesses(tx: Tx, userId: string): Promise<BusinessSummary[]> {
  const rows = await tx
    .select({ id: businesses.id, name: businesses.name, role: memberships.role })
    .from(memberships)
    .innerJoin(businesses, eq(businesses.id, memberships.businessId))
    .where(and(eq(memberships.userId, userId), isNull(memberships.revokedAt)));

  return rows.map((r) => ({ id: r.id, name: r.name, role: r.role }));
}

/**
 * Registers the device and allocates its counter code.
 *
 * The counter code is what makes offline billing possible: this device owns the
 * series INV/C<n>/2526/…, so it can number invoices with no network at all.
 * It is handed out exactly once, here, at registration.
 */
async function ensureDevice(
  tx: Tx,
  businessId: string,
  input: { deviceId?: string | undefined; deviceLabel?: string | undefined; platform?: string | undefined },
): Promise<string | null> {
  if (!input.deviceId) return null;

  await tx.execute(sql`select set_config('app.business_id', ${businessId}, true)`);

  const [known] = await tx.select().from(devices).where(eq(devices.id, input.deviceId));
  if (known) return known.id;

  const [existing] = await tx
    .select({ n: count() })
    .from(devices)
    .where(eq(devices.businessId, businessId));

  const counterCode = `C${(existing?.n ?? 0) + 1}`;

  await tx.insert(devices).values({
    id: input.deviceId,
    businessId,
    counterCode,
    label: input.deviceLabel ?? null,
    platform: input.platform ?? null,
  });

  return input.deviceId;
}

async function issueSession(
  tx: Tx,
  args: {
    userId: string;
    businessId: string;
    role: Role;
    deviceId: string | null;
    businesses: BusinessSummary[];
    familyId?: string;
  },
): Promise<Session> {
  const rawRefresh = generateRefreshToken();

  await tx.insert(refreshTokens).values({
    id: uuidv7(),
    familyId: args.familyId ?? uuidv7(),
    userId: args.userId,
    businessId: args.businessId,
    deviceId: args.deviceId,
    tokenHash: hashRefreshToken(rawRefresh),
    expiresAt: refreshExpiryFrom(),
  });

  const accessToken = await signAccessToken({
    sub: args.userId,
    biz: args.businessId,
    role: args.role,
    did: args.deviceId,
  });

  return {
    accessToken,
    refreshToken: rawRefresh,
    expiresIn: ACCESS_TTL_SECONDS,
    businessId: args.businessId,
    businesses: args.businesses,
  };
}
