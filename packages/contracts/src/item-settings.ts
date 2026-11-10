import { z } from "zod";
import { MAX_PROFILE_VERSION } from "./businesses.ts";
import { uuidSchema } from "./primitives.ts";

export const ITEM_STOCK_VALUATION_METHODS = [
  "purchase-with-tax",
  "purchase-without-tax",
  "sales-with-tax",
  "sales-without-tax",
] as const;

export const ITEM_EXPIRY_ALERT_PRESETS = [30, 60, 90] as const;

export const ITEM_BUILT_IN_FIELDS = [
  { key: "batch-number", label: "Batch No." },
  { key: "expiry-date", label: "Exp. Date" },
  { key: "manufacturing-date", label: "Mfg Date" },
] as const;

export const itemCustomFieldDefinitionSchema = z
  .object({
    id: uuidSchema.transform((id) => id.toLowerCase()),
    name: z.string().trim().min(1).max(120),
    archived: z.boolean(),
  })
  .strict();

const customFieldDefinitions = z
  .array(itemCustomFieldDefinitionSchema)
  .max(100)
  .refine(
    (fields) => new Set(fields.map((field) => field.id)).size === fields.length,
    "Custom field IDs must be unique",
  );

export const itemSettingsValuesSchema = z
  .object({
    stockValuationMethod: z.enum(ITEM_STOCK_VALUATION_METHODS),
    batchingEnabled: z.boolean(),
    expiryAlertEnabled: z.boolean(),
    expiryAlertDays: z.number().int().min(1).max(365),
    serialTrackingEnabled: z.boolean(),
    serialFieldLabel: z.string().trim().min(1).max(120),
    mrpEnabled: z.boolean(),
    showDiscountOnMrp: z.boolean(),
    wholesalePriceEnabled: z.boolean(),
    partyWisePriceEnabled: z.boolean(),
    customFields: customFieldDefinitions,
  })
  .strict();

export type ItemSettingsValues = z.infer<typeof itemSettingsValuesSchema>;

export function defaultItemSettingsValues(): ItemSettingsValues {
  return {
    stockValuationMethod: "purchase-without-tax",
    batchingEnabled: true,
    expiryAlertEnabled: true,
    expiryAlertDays: 30,
    serialTrackingEnabled: true,
    serialFieldLabel: "IMEI/Serial No",
    mrpEnabled: false,
    showDiscountOnMrp: false,
    wholesalePriceEnabled: false,
    partyWisePriceEnabled: false,
    customFields: [],
  };
}

export const patchItemSettingsSchema = z
  .object({
    mutationId: uuidSchema.transform((id) => id.toLowerCase()),
    baseVersion: z
      .number()
      .int()
      .min(0)
      .max(MAX_PROFILE_VERSION - 1),
    changes: itemSettingsValuesSchema
      .partial()
      .refine((changes) => Object.keys(changes).length > 0, "Provide at least one setting"),
  })
  .strict();

export type PatchItemSettingsInput = z.input<typeof patchItemSettingsSchema>;

export const itemSettingsResponseSchema = z.object({
  itemSettings: z.object({
    businessId: uuidSchema,
    version: z.number().int().min(0).max(MAX_PROFILE_VERSION),
    updatedAt: z.string().datetime().nullable(),
    updatedByUserId: uuidSchema.nullable(),
    values: itemSettingsValuesSchema,
  }),
});

export function mergeItemSettings(
  current: ItemSettingsValues,
  changes: PatchItemSettingsInput["changes"],
) {
  const definitions = new Map(current.customFields.map((field) => [field.id, field]));
  for (const field of changes.customFields ?? []) definitions.set(field.id, field);
  const activeNames = [...definitions.values()]
    .filter((field) => !field.archived)
    .map((field) => field.name.toLowerCase());
  const reservedNames = ITEM_BUILT_IN_FIELDS.map((field) => field.label.toLowerCase());
  if (
    new Set(activeNames).size !== activeNames.length ||
    activeNames.some((name) => reservedNames.includes(name))
  ) {
    return undefined;
  }
  const parsed = itemSettingsValuesSchema.safeParse({
    ...current,
    ...changes,
    customFields: [...definitions.values()],
  });
  return parsed.success ? parsed.data : undefined;
}
