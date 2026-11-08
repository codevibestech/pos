import type { BusinessSummary, DeviceInput, Session, Role, RegisterInput, LoginInput, VerifyOtpInput, CreateBusinessInput } from "@pos/contracts";
import { and, asc, count, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";

import { env } from "../../env.ts";
import { withSystem } from "../../db/system.ts";
import { appendSyncLog } from "../../db/sync.ts";
import { businessProfile } from "../businesses/businesses.profile.ts";
import { businesses, devices } from "../../db/schema/businesses.ts";
import { memberships, otpChallenges, refreshTokens, users } from "../../db/schema/auth.ts";
import { lockOtpPhone, PASSWORD_ATTEMPT_LIMIT, recordPasswordAttempt, selectBusiness } from "../../db/queries/auth.ts";
import { AppError, conflict, unauthorized } from "../../http/errors.ts";
import { MOCK_REGISTRATION_OTP, OTP_MAX_ATTEMPTS, OTP_MAX_PER_WINDOW, OTP_TTL_SECONDS, OTP_WINDOW_SECONDS, generateOtp, sendOtp } from "./otp.ts";
import { hashPassword, verifyPassword } from "./password.ts";
import { ACCESS_TTL_SECONDS, generateRefreshToken, hashOtp, hashRegistrationOtp, hashRefreshToken, refreshExpiryFrom, safeEqualHex, signAccessToken } from "./tokens.ts";

type Tx = Parameters<Parameters<typeof withSystem>[0]>[0];
type Outcome<T> = { ok: true; value: T } | { ok: false; error: AppError };
const accepted = <T>(value: T): Outcome<T> => ({ ok: true, value });
const denied = (message: string): Outcome<never> => ({ ok: false, error: unauthorized(message) });

/** Return security failures from the callback so their state changes COMMIT. */
async function committedOutcome<T>(operation: (tx: Tx) => Promise<Outcome<T>>): Promise<T> {
  const outcome = await withSystem(operation);
  if (!outcome.ok) throw outcome.error;
  return outcome.value;
}

function requireMethod(method: "password" | "otp"): void {
  if (env.AUTH_METHOD !== method) {
    throw new AppError(403, "auth_method_disabled", `Use ${env.AUTH_METHOD} authentication`);
  }
}

export function authConfig() {
  return { method: env.AUTH_METHOD, registrationEnabled: env.AUTH_METHOD === "password" && env.NODE_ENV !== "production" };
}

async function passwordBudget(phone: string): Promise<void> {
  const attempts = await withSystem((tx) => recordPasswordAttempt(tx, phone));
  if (attempts > PASSWORD_ATTEMPT_LIMIT) {
    throw new AppError(429, "too_many_requests", "Too many sign-in attempts. Try again in 15 minutes.");
  }
}

function requireRegistration(): void {
  requireMethod("password");
  if (env.NODE_ENV === "production") {
    throw new AppError(403, "registration_disabled", "Self-registration is not enabled in production");
  }
}

export async function requestRegistrationOtp(phone: string): Promise<void> {
  requireRegistration();
  await storeOtpChallenge(phone, hashRegistrationOtp(phone, MOCK_REGISTRATION_OTP));
  await sendOtp(phone, MOCK_REGISTRATION_OTP, "MOCK");
}

export async function register(input: RegisterInput): Promise<Session> {
  requireRegistration();
  await passwordBudget(input.phone);
  const passwordHash = await hashPassword(input.password);
  return committedOutcome<Session>(async (tx) => {
    const failure = await consumeOtp(tx, input.phone, hashRegistrationOtp(input.phone, input.code));
    if (failure) return { ok: false, error: failure };
    const [user] = await tx.insert(users).values({
      id: uuidv7(), phone: input.phone, passwordHash, name: input.name ?? null,
      defaultBusinessId: input.business.id,
    }).onConflictDoNothing({ target: users.phone }).returning({ id: users.id });
    if (!user) throw conflict("Account already exists. Sign in with its configured method.");
    await insertBusiness(tx, user.id, input.business);
    return accepted(await sessionForUser(tx, user.id, input));
  });
}

export async function login(input: LoginInput): Promise<Session> {
  requireMethod("password");
  await passwordBudget(input.phone);
  const user = await withSystem(async (tx) => {
    const [row] = await tx.select().from(users).where(eq(users.phone, input.phone));
    return row;
  });
  const valid = await verifyPassword(input.password, user?.passwordHash ?? null);
  if (!user || !valid) throw unauthorized("Invalid phone number or password");
  return withSystem((tx) => sessionForUser(tx, user.id, input));
}

export async function requestOtp(phone: string): Promise<void> {
  requireMethod("otp");
  const code = generateOtp();
  await storeOtpChallenge(phone, hashOtp(phone, code));
  await sendOtp(phone, code);
}

async function storeOtpChallenge(phone: string, codeHash: string): Promise<void> {
  await withSystem(async (tx) => {
    await lockOtpPhone(tx, phone);
    const windowStart = new Date(Date.now() - OTP_WINDOW_SECONDS * 1000);
    const [recent] = await tx.select({ n: count() }).from(otpChallenges)
      .where(and(eq(otpChallenges.phone, phone), gt(otpChallenges.createdAt, windowStart)));
    if ((recent?.n ?? 0) >= OTP_MAX_PER_WINDOW) {
      throw new AppError(429, "too_many_requests", "Too many codes requested. Try again in a few minutes.");
    }
    await tx.update(otpChallenges).set({ consumedAt: new Date() })
      .where(and(eq(otpChallenges.phone, phone), isNull(otpChallenges.consumedAt)));
    await tx.insert(otpChallenges).values({
      id: uuidv7(), phone, codeHash,
      expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
    });
  });
}

async function consumeOtp(tx: Tx, phone: string, codeHash: string): Promise<AppError | null> {
  await lockOtpPhone(tx, phone);
  const [challenge] = await tx.select().from(otpChallenges)
    .where(and(eq(otpChallenges.phone, phone), isNull(otpChallenges.consumedAt)))
    .orderBy(desc(otpChallenges.createdAt)).limit(1).for("update");
  if (!challenge || challenge.expiresAt <= new Date()) return unauthorized("Code expired. Request a new one.");
  if (challenge.attempts >= OTP_MAX_ATTEMPTS) return unauthorized("Too many incorrect attempts. Request a new code.");
  if (!safeEqualHex(challenge.codeHash, codeHash)) {
    await tx.update(otpChallenges).set({ attempts: sql`${otpChallenges.attempts} + 1` })
      .where(eq(otpChallenges.id, challenge.id));
    return unauthorized("Incorrect code");
  }
  await tx.update(otpChallenges).set({ consumedAt: new Date() }).where(eq(otpChallenges.id, challenge.id));
  return null;
}

export async function verifyOtp(input: VerifyOtpInput): Promise<Session> {
  requireMethod("otp");
  return committedOutcome<Session>(async (tx) => {
    const failure = await consumeOtp(tx, input.phone, hashOtp(input.phone, input.code));
    if (failure) return { ok: false, error: failure };
    await tx.insert(users).values({ id: uuidv7(), phone: input.phone })
      .onConflictDoNothing({ target: users.phone });
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.phone, input.phone));
    if (!user) throw new Error("failed to create user");
    return accepted(await sessionForUser(tx, user.id, input));
  });
}

/** Serialize session operations per user, including refresh, reuse and logout. */
async function lockUser(tx: Tx, userId: string) {
  const [user] = await tx.select({ defaultBusinessId: users.defaultBusinessId }).from(users).where(eq(users.id, userId)).for("update");
  if (!user) throw unauthorized("Account no longer exists");
  return user;
}

export async function refresh(rawToken: string, switchTo?: string, deviceInput: DeviceInput = {}): Promise<Session> {
  return committedOutcome<Session>(async (tx) => {
    const tokenHash = hashRefreshToken(rawToken);
    const [hint] = await tx.select({ userId: refreshTokens.userId }).from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash));
    if (!hint) return denied("Invalid refresh token");
    const user = await lockUser(tx, hint.userId);
    // Re-read after the lock: another refresh may have consumed it while waiting.
    const [existing] = await tx.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash));
    if (!existing) return denied("Invalid refresh token");
    if (existing.usedAt || existing.revokedAt) {
      await tx.update(refreshTokens).set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.familyId, existing.familyId), isNull(refreshTokens.revokedAt)));
      return denied("Refresh token reused. All sessions for this device were revoked.");
    }
    if (existing.expiresAt <= new Date()) return denied("Refresh token expired");
    const owned = await listBusinesses(tx, existing.userId);
    const targetId = switchTo ?? existing.businessId ?? defaultBusiness(owned, user.defaultBusinessId)?.id ?? null;
    const target = targetId === null ? null : owned.find((business) => business.id === targetId);
    if (targetId !== null && !target) return denied("No longer a member of that business");
    if (target && existing.businessId === target.id) {
      const [membership] = await tx.select({ sessionVersion: memberships.sessionVersion }).from(memberships)
        .where(and(eq(memberships.businessId, target.id), eq(memberships.userId, existing.userId), isNull(memberships.revokedAt)));
      if (!membership || membership.sessionVersion !== existing.membershipSessionVersion) return denied("Business session was revoked; sign in again");
    }
    // Devices belong to a business. A different business must not inherit the
    // old business's device identity. A caller may provide its new device ID.
    const sameBusiness = existing.businessId === null || existing.businessId === targetId;
    const deviceId = deviceInput.deviceId ?? (sameBusiness ? existing.deviceId : null);
    const registered = target ? await ensureDevice(tx, target.id, { ...deviceInput, deviceId: deviceId ?? undefined }) : null;
    await tx.update(refreshTokens).set({ usedAt: new Date() }).where(eq(refreshTokens.id, existing.id));
    return accepted(await issueSession(tx, {
      userId: existing.userId, businessId: target?.id ?? null, role: target?.role ?? null,
      deviceId: registered?.id ?? deviceId, counterCode: registered?.counterCode ?? null,
      businesses: owned, familyId: existing.familyId,
    }));
  });
}

export async function logout(rawToken: string): Promise<void> {
  await withSystem(async (tx) => {
    const [existing] = await tx.select({ familyId: refreshTokens.familyId, userId: refreshTokens.userId })
      .from(refreshTokens).where(eq(refreshTokens.tokenHash, hashRefreshToken(rawToken)));
    if (!existing) return;
    await lockUser(tx, existing.userId);
    await tx.update(refreshTokens).set({ revokedAt: new Date() }).where(eq(refreshTokens.familyId, existing.familyId));
  });
}

export async function createBusiness(userId: string, input: CreateBusinessInput): Promise<BusinessSummary> {
  return withSystem(async (tx) => {
    await lockUser(tx, userId);
    return insertBusiness(tx, userId, input);
  });
}

async function insertBusiness(tx: Tx, userId: string, input: CreateBusinessInput): Promise<BusinessSummary> {
  await selectBusiness(tx, input.id);
  const [created] = await tx.insert(businesses).values({
    id: input.id, name: input.name, stateCode: input.stateCode ?? null, gstin: input.gstin ?? null,
    updatedByUserId: userId,
  }).onConflictDoNothing({ target: businesses.id }).returning();
  if (!created) throw conflict("Business already exists");
  await tx.insert(memberships).values({ id: uuidv7(), userId, businessId: created.id, role: "owner" });
  await appendSyncLog(tx, {
    businessId: created.id, entity: "business", entityId: created.id, op: "create",
    version: created.version, payload: businessProfile(created),
  });
  return { id: created.id, name: created.name, role: "owner" };
}

function defaultBusiness(available: BusinessSummary[], preferredId: string | null) {
  return available.find((business) => business.id === preferredId) ?? available[0];
}

async function sessionForUser(tx: Tx, userId: string, input: DeviceInput): Promise<Session> {
  const user = await lockUser(tx, userId);
  const owned = await listBusinesses(tx, userId);
  const active = defaultBusiness(owned, user.defaultBusinessId);
  const device = active ? await ensureDevice(tx, active.id, input) : null;
  return issueSession(tx, {
    userId, businessId: active?.id ?? null, role: active?.role ?? null,
    deviceId: device?.id ?? input.deviceId ?? null, counterCode: device?.counterCode ?? null, businesses: owned,
  });
}

/** Read system memberships first, then each business under its own RLS context. */
async function listBusinesses(tx: Tx, userId: string): Promise<BusinessSummary[]> {
  const owned = await tx.select({ businessId: memberships.businessId, role: memberships.role }).from(memberships)
    .where(and(eq(memberships.userId, userId), isNull(memberships.revokedAt))).orderBy(asc(memberships.businessId));
  const result: BusinessSummary[] = [];
  for (const membership of owned) {
    await selectBusiness(tx, membership.businessId);
    const [business] = await tx.select({ id: businesses.id, name: businesses.name }).from(businesses)
      .where(and(eq(businesses.id, membership.businessId), isNull(businesses.deletedAt)));
    if (business) result.push({ ...business, role: membership.role });
  }
  return result;
}

async function ensureDevice(tx: Tx, businessId: string, input: DeviceInput) {
  if (!input.deviceId) return null;
  await selectBusiness(tx, businessId);
  // Serialize allocation using the existing business row, preserving the series format.
  await tx.select({ id: businesses.id }).from(businesses).where(eq(businesses.id, businessId)).for("update");
  const [known] = await tx.select().from(devices).where(eq(devices.id, input.deviceId));
  if (known) {
    await tx.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, known.id));
    return known;
  }
  const [existing] = await tx.select({ n: count() }).from(devices).where(eq(devices.businessId, businessId));
  const [created] = await tx.insert(devices).values({
    id: input.deviceId, businessId, counterCode: `C${(existing?.n ?? 0) + 1}`,
    label: input.deviceLabel ?? null, platform: input.platform ?? null, lastSeenAt: new Date(),
  }).onConflictDoNothing({ target: devices.id }).returning();
  if (!created) throw conflict("Register a separate device ID for this business");
  return created;
}

async function issueSession(tx: Tx, args: {
  userId: string; businessId: string | null; role: Role | null; deviceId: string | null;
  counterCode: string | null; businesses: BusinessSummary[]; familyId?: string;
}): Promise<Session> {
  const [membership] = args.businessId === null ? [] : await tx.select({ sessionVersion: memberships.sessionVersion }).from(memberships)
    .where(and(eq(memberships.businessId, args.businessId), eq(memberships.userId, args.userId), isNull(memberships.revokedAt)));
  if (args.businessId !== null && !membership) throw unauthorized("No longer a member of that business");
  const rawRefresh = generateRefreshToken();
  await tx.insert(refreshTokens).values({
    id: uuidv7(), familyId: args.familyId ?? uuidv7(), userId: args.userId,
    businessId: args.businessId, deviceId: args.deviceId, membershipSessionVersion: membership?.sessionVersion ?? 1,
    tokenHash: hashRefreshToken(rawRefresh), expiresAt: refreshExpiryFrom(),
  });
  const claims = args.businessId === null
    ? { sub: args.userId, biz: null, role: null, did: args.deviceId } as const
    : { sub: args.userId, biz: args.businessId, role: args.role!, did: args.deviceId, mv: membership!.sessionVersion };
  return {
    accessToken: await signAccessToken(claims), refreshToken: rawRefresh,
    expiresIn: ACCESS_TTL_SECONDS, businessId: args.businessId, businesses: args.businesses,
    deviceId: args.deviceId, counterCode: args.counterCode,
  };
}
