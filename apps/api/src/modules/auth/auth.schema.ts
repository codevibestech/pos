import { z } from "zod";
import { ROLES } from "../../db/schema/auth.ts";

/** E.164. Storing one canonical format keeps "same person" unambiguous. */
export const phoneSchema = z
  .string()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone must be E.164, e.g. +919876543210");

export const requestOtpSchema = z.object({ phone: phoneSchema });

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^\d{6}$/),
  /** Client-generated UUIDv7 identifying this install. */
  deviceId: z.string().uuid().optional(),
  deviceLabel: z.string().max(80).optional(),
  platform: z.enum(["android", "ios", "windows", "web"]).optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20),
});

export const switchBusinessSchema = z.object({
  refreshToken: z.string().min(20),
  businessId: z.string().uuid(),
});

export const createBusinessSchema = z.object({
  id: z.string().uuid(),
  name: z.string().min(1).max(200),
  /** GST state code, e.g. 29 for Karnataka. Decides intra vs inter-state supply. */
  stateCode: z.number().int().min(1).max(99),
  gstin: z.string().length(15).optional(),
});

export const roleSchema = z.enum(ROLES);
