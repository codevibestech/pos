import { z } from "zod";
import type { OfflineAccessView } from './offline-access.ts';
import { roleSchema } from "./roles.ts";
import { BUSINESS_NAME_MAX_LENGTH, authMethodSchema, loginPasswordSchema, otpCodeSchema, passwordSchema, phoneSchema, platformSchema, stateCodeSchema } from "./primitives.ts";

export const requestOtpSchema = z.object({ phone: phoneSchema });

export const deviceSchema = z.object({
  deviceId: z.string().uuid().optional(),
  deviceLabel: z.string().max(80).optional(),
  platform: platformSchema.optional(),
});

export const registrationCredentialsSchema = z.object({
  phone: phoneSchema,
  password: passwordSchema,
  name: z.string().trim().min(1).max(BUSINESS_NAME_MAX_LENGTH).optional(),
});
export const loginSchema = deviceSchema.extend({
  phone: phoneSchema,
  password: loginPasswordSchema,
});

export const verifyOtpSchema = deviceSchema.extend({ phone: phoneSchema, code: otpCodeSchema });

export const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

export const switchBusinessSchema = deviceSchema.extend({
  refreshToken: z.string().min(20),
  businessId: z.string().uuid(),
});

export const createBusinessSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(BUSINESS_NAME_MAX_LENGTH),
  /** Optional at creation; omitted means unknown, never a default GST jurisdiction. */
  stateCode: stateCodeSchema.optional(),
  gstin: z.string().length(15).optional(),
});

export const registerSchema = deviceSchema.merge(registrationCredentialsSchema).extend({
  code: otpCodeSchema,
  business: createBusinessSchema.extend({ name: createBusinessSchema.shape.name.trim().min(1) }),
});


export const businessSummarySchema = z.object({ id: z.string().uuid(), name: z.string(), role: roleSchema });
export const sessionResponseSchema = z.object({
  accessToken: z.string(), refreshToken: z.string(), expiresIn: z.number().int(),
  businessId: z.string().uuid().nullable(), businesses: z.array(businessSummarySchema),
  deviceId: z.string().uuid().nullable(), counterCode: z.string().nullable(),
});
export const authConfigResponseSchema = z.object({ method: authMethodSchema, registrationEnabled: z.boolean() });
export const businessCreatedResponseSchema = z.object({ business: businessSummarySchema });
export const accountContextResponseSchema = z.object({
  userId: z.string().uuid(), businessId: z.string().uuid().nullable(),
  role: roleSchema.nullable(), deviceId: z.string().uuid().nullable(),
});
// Decoded shape only. Signature, expiry, issuer and audience verification stay server-side.
const claimIdentity = z.object({ sub: z.string().min(1), did: z.string().nullable(), mv: z.number().int().positive().optional() });
export const accessClaimsSchema = z.union([
  claimIdentity.extend({ biz: z.null(), role: z.null() }),
  claimIdentity.extend({ biz: z.string().min(1), role: roleSchema }),
]);
export type AccessClaims = z.infer<typeof accessClaimsSchema>;
export type BusinessSummary = z.infer<typeof businessSummarySchema>;
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
export type Session = SessionResponse;
export type AuthConfig = z.infer<typeof authConfigResponseSchema>;
export type DeviceInput = z.infer<typeof deviceSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type CreateBusinessInput = z.infer<typeof createBusinessSchema>;
export type BusinessCreatedResponse = z.infer<typeof businessCreatedResponseSchema>;

export type SwitchBusinessInput = z.infer<typeof switchBusinessSchema>;

export type AccountContext = z.infer<typeof accountContextResponseSchema>;

export type SessionContextSnapshot = {
  session: Pick<SessionResponse, "businesses">;
  context: AccountContext;
  offlineAccess?: OfflineAccessView;
};

export const otpRequestResponseSchema = z.object({ sent: z.literal(true) });
