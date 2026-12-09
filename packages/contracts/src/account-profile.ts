import { z } from "zod";
import { emailSchema, phoneSchema, uuidSchema } from "./primitives.ts";
import { MAX_PROFILE_VERSION } from "./businesses.ts";

export const accountProfileSchema = z
  .object({
    userId: uuidSchema,
    name: z.string().nullable(),
    phone: phoneSchema,
    email: emailSchema.nullable(),
    version: z.number().int().positive().max(MAX_PROFILE_VERSION),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const accountProfileResponseSchema = z.object({ profile: accountProfileSchema }).strict();
export const accountProfileChangesSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    email: emailSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    "Provide a profile change",
  );
export const patchAccountProfileSchema = z
  .object({
    mutationId: uuidSchema.transform((value) => value.toLowerCase()),
    baseVersion: z
      .number()
      .int()
      .positive()
      .max(MAX_PROFILE_VERSION - 1),
    changes: accountProfileChangesSchema,
  })
  .strict();
export type AccountProfile = z.infer<typeof accountProfileSchema>;
export type PatchAccountProfileInput = z.input<typeof patchAccountProfileSchema>;
export type AccountProfileResponse = z.infer<typeof accountProfileResponseSchema>;
