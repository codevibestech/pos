import { createHmac } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../../env.ts";

const key = createHmac("sha256", env.JWT_SECRET).update("pos-online-store-v1").digest();
const issuer = "pos-online-store";
type Purpose = "shopper-session" | "checkout-quote" | "invoice-review";

export function issueStoreToken(
  purpose: Purpose,
  subject: string,
  businessId: string,
  seconds: number,
) {
  const expires = Math.floor(Date.now() / 1000) + seconds;
  return new SignJWT({ businessId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(purpose)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime(expires)
    .sign(key)
    .then((accessToken) => ({ accessToken, expiresAt: new Date(expires * 1000).toISOString() }));
}

export async function readStoreToken(token: string, purpose: Purpose) {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer,
      audience: purpose,
      algorithms: ["HS256"],
    });
    if (typeof payload.businessId === "string" && typeof payload.sub === "string")
      return { businessId: payload.businessId, subject: payload.sub };
  } catch {
    // The caller returns the same error for expired and malformed tokens.
  }
  return null;
}

export function shopperRateKey(businessId: string, phone: string) {
  return createHmac("sha256", key).update(`shopper-rate:${businessId}:${phone}`).digest("hex");
}
