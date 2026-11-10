import { z } from "zod";

export const uuidSchema = z.string().uuid();
export const BUSINESS_NAME_MAX_LENGTH = 200;
export const stateCodeSchema = z.number().int().min(1).max(99);
export const phoneSchema = z.string().regex(/^\+[1-9]\d{7,14}$/, "Phone must be E.164, e.g. +919876543210");
export const localMobileNumberSchema = z.string().regex(/^\d{10}$/, "Enter a 10-digit mobile number.");
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);
export const loginPasswordSchema = z.string().min(1).max(PASSWORD_MAX_LENGTH);
export const OTP_LENGTH = 6;
export const otpCodeSchema = z.string().regex(/^\d{6}$/);
export const PLATFORMS = ["android", "ios", "windows", "web"] as const;
export const platformSchema = z.enum(PLATFORMS);
export const AUTH_METHODS = ["password", "otp"] as const;
export const authMethodSchema = z.enum(AUTH_METHODS);
export type AuthMethod = z.infer<typeof authMethodSchema>;

export const contactPhoneSchema = z.string().trim().regex(/^\+?[0-9]{7,15}$/, "Use 7–15 digits with an optional leading +");
/** Allows incomplete drafts while rejecting an edit or paste containing other characters. */
export function isPhoneInputEdit(value: string, allowCountryCode = true): boolean {
  return (allowCountryCode ? /^\+?[0-9]*$/ : /^[0-9]*$/).test(value);
}

export const optionalContactPhoneInputSchema = z.string().trim().pipe(z.literal("").or(contactPhoneSchema));
export const pincodeSchema = z.string().regex(/^[0-9]{6}$/, "Pincode must contain six digits");
// Format checks only: no checksum, government lookup or ownership verification.
export const gstinSchema = z.string().trim().toUpperCase().regex(/^[0-9A-Z]{15}$/);
export const panNumberSchema = z.string().trim().toUpperCase().regex(/^[A-Z]{5}[0-9]{4}[A-Z]$/, "Invalid PAN. Use a format like ABCDE1234F.");

/** Local input convenience; API requests always carry the canonical phone. */
export function normalizeLoginPhone(input: string): string {
  const local = localMobileNumberSchema.safeParse(input.trim());
  return local.success ? `+91${local.data}` : input.trim();
}

export const loginPhoneInputSchema = z.string().transform(normalizeLoginPhone).refine(
  (value) => phoneSchema.safeParse(value).success,
  "Enter a 10-digit mobile number or include the country code, e.g. +919876543210.",
);

export const stateCodeInputSchema = z.string().regex(/^[0-9]{1,2}$/).transform(Number).pipe(stateCodeSchema);

export const emailSchema = z.string().trim().max(254).email();
