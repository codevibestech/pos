import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify, type JWTPayload } from "jose";

import { env } from "../../env.ts";
import type { Role } from "../../db/schema/auth.ts";

const secret = new TextEncoder().encode(env.JWT_SECRET);

/**
 * Access tokens are short-lived even though devices go offline for days.
 *
 * That sounds wrong until you notice a device needs NO token to work offline —
 * it reads and writes its own SQLite. A token is only needed to sync, and a
 * device that is syncing is by definition online and can refresh. So the access
 * token can stay short without ever blocking a shopkeeper mid-sale.
 */
export const ACCESS_TTL_SECONDS = 60 * 60; // 1 hour
export const REFRESH_TTL_DAYS = 90;

export interface AccessClaims {
  sub: string;        // userId
  biz: string;        // businessId — the tenant key RLS reads
  role: Role;
  did: string | null; // deviceId
}

export async function signAccessToken(claims: AccessClaims): Promise<string> {
  return new SignJWT({ biz: claims.biz, role: claims.role, did: claims.did })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer("pos-api")
    .setAudience("pos-app")
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(secret);
}

/** Returns null for any invalid token — expired, tampered, wrong issuer. */
export async function verifyAccessToken(token: string): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      issuer: "pos-api",
      audience: "pos-app",
      algorithms: ["HS256"], // pinned: never let the token choose its own algorithm
    });
    return toClaims(payload);
  } catch {
    return null;
  }
}

function toClaims(payload: JWTPayload): AccessClaims | null {
  const { sub, biz, role, did } = payload as JWTPayload & Partial<AccessClaims>;
  if (typeof sub !== "string" || typeof biz !== "string" || typeof role !== "string") {
    return null;
  }
  return { sub, biz, role: role as Role, did: typeof did === "string" ? did : null };
}

/**
 * Refresh tokens are opaque random bytes, not JWTs — they must be revocable,
 * and a self-contained token cannot be taken back.
 */
export function generateRefreshToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Plain SHA-256 is enough: 256 bits of entropy leaves nothing to brute force. */
export function hashRefreshToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * OTPs are hashed with an HMAC keyed by the server secret.
 *
 * A six-digit code has a million possibilities — a plain hash of it is
 * reversible in under a second if the database leaks. Keying the hash means
 * the database alone is not enough to recover a code.
 */
export function hashOtp(phone: string, code: string): string {
  return createHmac("sha256", env.JWT_SECRET).update(`${phone}:${code}`).digest("hex");
}

/** Constant-time, so response timing cannot reveal a code digit by digit. */
export function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "hex");
  const right = Buffer.from(b, "hex");
  if (left.length !== right.length || left.length === 0) return false;
  return timingSafeEqual(left, right);
}

export function refreshExpiryFrom(now: Date = new Date()): Date {
  return new Date(now.getTime() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
}
