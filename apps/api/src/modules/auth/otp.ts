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
export const MOCK_REGISTRATION_OTP = "123456";

/**
 * Delivery. Stubbed until an SMS provider is wired up.
 *
 * Mock signup sends nothing. Development sign-in logs the generated code.
 * In production that would put a live credential in the logs, so it refuses
 * instead — a failed login beats a silently insecure one.
 */
export async function sendOtp(phone: string, code: string, mode?: "MOCK"): Promise<void> {
  if (env.NODE_ENV === "production") {
    throw new Error("No SMS provider configured — set MSG_PROVIDER_KEY and implement sendOtp");
  }
  if (mode === "MOCK") return;
  console.log(`[otp] ${phone} -> ${code}`);
}
