/**
 * Unit tests for the token layer. No database needed — this is where the
 * security-critical logic lives, so it should be testable without one.
 */
process.env.JWT_SECRET ??= "test-secret-at-least-32-characters-long";
process.env.DATABASE_URL ??= "postgresql://localhost:5432/unused";

import { test } from "node:test";
import assert from "node:assert/strict";
import { SignJWT } from "jose";

const {
  generateRefreshToken,
  hashOtp,
  hashRefreshToken,
  refreshExpiryFrom,
  safeEqualHex,
  signAccessToken,
  verifyAccessToken,
} = await import("./tokens.ts");
const { generateOtp } = await import("./otp.ts");

const secret = new TextEncoder().encode(process.env.JWT_SECRET!);
const claims = { sub: "user-1", biz: "biz-1", role: "owner" as const, did: "device-1" };

test("a signed token round-trips its claims", async () => {
  const verified = await verifyAccessToken(await signAccessToken(claims));
  assert.deepEqual(verified, claims);
});

test("a new account gets a verifiable token with no business privileges", async () => {
  const account = { sub: "new-user", biz: null, role: null, did: null } as const;
  assert.deepEqual(await verifyAccessToken(await signAccessToken(account)), account);
});

test("signed but inconsistent business/role claims are rejected", async () => {
  for (const claims of [
    { biz: null, role: "owner", did: null },
    { biz: "biz-1", role: "superadmin", did: null },
    { biz: "", role: "owner", did: null },
    { biz: "biz-1", role: "owner", did: 123 },
  ]) {
    const token = await new SignJWT(claims).setProtectedHeader({ alg: "HS256" })
      .setSubject("user-1").setIssuer("pos-api").setAudience("pos-app").setExpirationTime("1h").sign(secret);
    assert.equal(await verifyAccessToken(token), null);
  }
});

test("a tampered token is rejected", async () => {
  const token = await signAccessToken(claims);
  const [header, payload, sig] = token.split(".");

  // Swap the business id in the payload, keep the original signature.
  const forged = JSON.parse(Buffer.from(payload!, "base64url").toString());
  forged.biz = "someone-elses-business";
  const tampered = [
    header,
    Buffer.from(JSON.stringify(forged)).toString("base64url"),
    sig,
  ].join(".");

  assert.equal(await verifyAccessToken(tampered), null);
});

test("a token signed with a different secret is rejected", async () => {
  const foreign = await new SignJWT({ biz: "biz-1", role: "owner", did: null })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-1")
    .setIssuer("pos-api")
    .setAudience("pos-app")
    .setExpirationTime("1h")
    .sign(new TextEncoder().encode("a-completely-different-secret-value-x"));

  assert.equal(await verifyAccessToken(foreign), null);
});

test("an expired token is rejected", async () => {
  const expired = await new SignJWT({ biz: "biz-1", role: "owner", did: null })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-1")
    .setIssuer("pos-api")
    .setAudience("pos-app")
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    .sign(secret);

  assert.equal(await verifyAccessToken(expired), null);
});

test("a token from another issuer or audience is rejected", async () => {
  const wrongIssuer = await new SignJWT({ biz: "biz-1", role: "owner", did: null })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-1")
    .setIssuer("some-other-service")
    .setAudience("pos-app")
    .setExpirationTime("1h")
    .sign(secret);

  assert.equal(await verifyAccessToken(wrongIssuer), null);
});

test('an unsigned "alg: none" token is rejected', async () => {
  // The classic JWT attack: strip the signature and claim the algorithm is none.
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({
      sub: "attacker",
      biz: "victim-business",
      role: "owner",
      iss: "pos-api",
      aud: "pos-app",
      exp: Math.floor(Date.now() / 1000) + 3600,
    }),
  ).toString("base64url");

  assert.equal(await verifyAccessToken(`${header}.${payload}.`), null);
});

test("garbage is rejected rather than throwing", async () => {
  for (const junk of ["", "not-a-token", "a.b.c", "Bearer x"]) {
    assert.equal(await verifyAccessToken(junk), null);
  }
});

test("OTP hashes are bound to the phone number", () => {
  // The same code for a different number must not validate.
  assert.notEqual(hashOtp("+919876543210", "123456"), hashOtp("+919999999999", "123456"));
  assert.equal(hashOtp("+919876543210", "123456"), hashOtp("+919876543210", "123456"));
  assert.notEqual(hashOtp("+919876543210", "123456"), hashOtp("+919876543210", "123457"));
});

test("OTP codes are six digits and vary", () => {
  const codes = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const code = generateOtp();
    assert.match(code, /^\d{6}$/);
    codes.add(code);
  }
  assert.ok(codes.size > 150, `expected varied codes, got ${codes.size} distinct of 200`);
});

test("safeEqualHex compares correctly and survives bad input", () => {
  assert.ok(safeEqualHex("abcd", "abcd"));
  assert.ok(!safeEqualHex("abcd", "abce"));
  assert.ok(!safeEqualHex("abcd", "abcdef"));
  assert.ok(!safeEqualHex("", ""));
});

test("refresh tokens are unique, high-entropy, and stored only as a hash", () => {
  const tokens = new Set<string>();
  for (let i = 0; i < 500; i++) tokens.add(generateRefreshToken());
  assert.equal(tokens.size, 500, "every refresh token must be distinct");

  const raw = generateRefreshToken();
  assert.ok(raw.length >= 40, "expected 256 bits of entropy");
  assert.equal(hashRefreshToken(raw).length, 64, "sha-256 hex");
  assert.notEqual(hashRefreshToken(raw), raw);
  assert.equal(hashRefreshToken(raw), hashRefreshToken(raw));
});

test("refresh expiry is 90 days out", () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const days = (refreshExpiryFrom(now).getTime() - now.getTime()) / 86_400_000;
  assert.equal(days, 90);
});
