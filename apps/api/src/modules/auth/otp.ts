import { randomInt } from "node:crypto";
import { env } from "../../env.ts";

/** Six digits, uniform. randomInt is CSPRNG-backed; Math.random is not. */
export function generateOtp(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export const OTP_TTL_SECONDS = 5 * 60;
export const OTP_MAX_ATTEMPTS = 3;
/** Requests allowed per phone inside the window before we refuse. */
export const OTP_MAX_PER_WINDOW = 5;
export const OTP_WINDOW_SECONDS = 15 * 60;

/**
 * Delivery. Stubbed until an SMS provider is wired up.
 *
 * In development the code is logged so you can sign in without a provider.
 * In production that would put a live credential in the logs, so it refuses
 * instead — a failed login beats a silently insecure one.
 */
export async function deliverOtp(phone: string, code: string): Promise<void> {
  if (env.NODE_ENV === "production") {
    throw new Error("No SMS provider configured — set MSG_PROVIDER_KEY and implement deliverOtp");
  }
  console.log(`[otp] ${phone} -> ${code}`);
}
