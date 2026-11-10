import { z } from "zod";
import {
  BUSINESS_NAME_MAX_LENGTH,
  emailSchema,
  contactPhoneSchema,
  gstinSchema,
  panNumberSchema,
  pincodeSchema,
  stateCodeSchema,
} from "./primitives.ts";

import {
  BUSINESS_CATALOG_VERSION,
  BUSINESS_TYPES,
  INDUSTRY_TYPES,
  REGISTRATION_TYPES,
} from "./businesses.catalogs.ts";

function ids<T extends { id: string }>(catalog: readonly T[]): [T["id"], ...T["id"][]] {
  return catalog.map((entry) => entry.id) as [T["id"], ...T["id"][]];
}

const businessType = z.enum(ids(BUSINESS_TYPES));
const industryType = z.enum(ids(INDUSTRY_TYPES));
const registrationType = z.enum(ids(REGISTRATION_TYPES));
export const MAX_PROFILE_VERSION = 2_147_483_647;

export const businessCustomFieldSchema = z
  .object({
    id: z.string().uuid(),
    label: z.string().trim().min(1).max(200),
    value: z.string().trim().max(200),
  })
  .strict();
const uniqueValues = <T>(values: T[]) => new Set(values).size === values.length;

export const profileChangesSchema = z
  .object({
    name: z.string().trim().min(1).max(BUSINESS_NAME_MAX_LENGTH),
    // Contact details are independent of the user's sign-in identity.
    phone: contactPhoneSchema.nullable(),
    email: emailSchema.nullable(),
    billingAddress: z.string().trim().max(2000).nullable(),
    stateCode: stateCodeSchema,
    pincode: pincodeSchema.nullable(),
    city: z.string().trim().max(120).nullable(),
    gstRegistered: z.boolean().nullable(),
    // These are metadata format checks, not government registration verification.
    gstin: gstinSchema.nullable(),
    panNumber: panNumberSchema.nullable(),
    businessTypes: z
      .array(businessType)
      .max(BUSINESS_TYPES.length)
      .refine(uniqueValues, "Business types must be unique"),
    industryType: industryType.nullable(),
    registrationType: registrationType.nullable(),
    customFields: z
      .array(businessCustomFieldSchema)
      .max(20)
      .refine(
        (fields) => uniqueValues(fields.map((field) => field.id)),
        "Custom field IDs must be unique",
      ),
  })
  .partial()
  .strict()
  .refine((changes) => Object.keys(changes).length > 0, "Supply at least one profile field");

export const patchBusinessSchema = z
  .object({
    mutationId: z.string().uuid(),
    baseVersion: z
      .number()
      .int()
      .positive()
      .max(MAX_PROFILE_VERSION - 1),
    changes: profileChangesSchema,
  })
  .strict();

// Responses allow legacy metadata accepted by older create-business clients.
// Input normalization/validation belongs to the patch schema above.
export const businessProfileSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    billingAddress: z.string().nullable(),
    stateCode: z.number().int().nullable(),
    pincode: z.string().nullable(),
    city: z.string().nullable(),
    gstRegistered: z.boolean().nullable(),
    gstin: z.string().nullable(),
    panNumber: z.string().nullable(),
    businessTypes: z.array(z.string()),
    industryType: z.string().nullable(),
    registrationType: z.string().nullable(),
    customFields: z.array(
      z.object({ id: z.string().uuid(), label: z.string(), value: z.string() }),
    ),
    version: z.number().int().positive(),
    updatedAt: z.string().datetime({ offset: true }),
    updatedByUserId: z.string().uuid().nullable(),
  })
  .strict();
export const businessProfileResponseSchema = z.object({ business: businessProfileSchema }).strict();
const catalogEntry = z.object({ id: z.string(), label: z.string() }).strict();
export const businessCatalogsResponseSchema = z
  .object({
    version: z.literal(BUSINESS_CATALOG_VERSION),
    businessTypes: z.array(catalogEntry),
    industryTypes: z.array(catalogEntry),
    registrationTypes: z.array(catalogEntry),
  })
  .strict();
export type PatchBusinessInput = z.infer<typeof patchBusinessSchema>;
export type BusinessProfile = z.infer<typeof businessProfileSchema>;

export type BusinessCustomField = z.infer<typeof businessCustomFieldSchema>;

/** Run against a full form or a saved profile merged with its partial patch. */
export function businessRegistrationIssue(profile: {
  gstRegistered: boolean | null;
  gstin: string | null;
}): string | null {
  if (profile.gstRegistered === true && !profile.gstin)
    return "A registered business requires GSTIN";
  if (profile.gstRegistered === false && profile.gstin !== null)
    return "Clear GSTIN when marking the business as unregistered";
  return null;
}

export type BusinessCatalogs = z.infer<typeof businessCatalogsResponseSchema>;
export type BusinessProfileResponse = z.infer<typeof businessProfileResponseSchema>;
