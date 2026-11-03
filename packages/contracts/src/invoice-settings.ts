import { z } from "zod";
import { MAX_PROFILE_VERSION } from "./businesses.ts";
import { uuidSchema } from "./primitives.ts";

// Application IDs, not myBillBook's private enum values. Bounds other than the
// observed 500-character terms limit are explicit POS input policy.
export const INVOICE_DOCUMENT_TYPES = ["sales-invoice", "credit-note", "debit-note", "delivery-challan", "proforma-invoice", "purchase-invoice", "purchase-return", "quotation", "sales-return", "purchase-order"] as const;
export const invoiceDocumentTypeSchema = z.enum(INVOICE_DOCUMENT_TYPES);
export const INVOICE_THEMES = [
  { id: "luxury", label: "Luxury" }, { id: "stylish", label: "Stylish" },
  { id: "advanced-gst-tally", label: "Advanced GST (Tally)" }, { id: "advanced-gst", label: "Advanced GST" },
  { id: "billbook", label: "Billbook" }, { id: "advanced-gst-a5", label: "Advanced GST (A5)" },
  { id: "billbook-a5", label: "Billbook (A5)" }, { id: "modern", label: "Modern" }, { id: "simple", label: "Simple" },
] as const;
export const invoiceThemeSchema = z.enum(INVOICE_THEMES.map(t => t.id) as [typeof INVOICE_THEMES[number]["id"], ...typeof INVOICE_THEMES[number]["id"][]]);
export const INVOICE_COLUMN_KEYS = ["quantity", "rate", "batch-number", "expiry-date", "manufacturing-date"] as const;
const label = z.string().trim().min(1).max(200);
const nonempty = <T extends z.AnyZodObject>(schema: T) => schema.partial().strict()
  .refine(value => Object.values(value).some(v => v !== undefined), "Supply at least one setting");
const unique = <T>(values: T[]) => new Set(values).size === values.length;

export const invoiceCustomFieldSchema = z.object({
  id: uuidSchema.toLowerCase(), label, defaultValue: z.string().max(500), visible: z.boolean().default(true),
}).strict();
const customFields = z.array(invoiceCustomFieldSchema).max(20)
  .refine(fields => unique(fields.map(f => f.id)), "Custom field IDs must be unique");
export const invoiceColumnSchema = z.object({ key: z.enum(INVOICE_COLUMN_KEYS), label, visible: z.boolean() }).strict();
const columns = z.array(invoiceColumnSchema).length(INVOICE_COLUMN_KEYS.length)
  .refine(value => unique(value.map(c => c.key)), "Include each built-in column exactly once");
export const invoiceCustomColumnSchema = invoiceCustomFieldSchema.extend({ visible: z.boolean() }).strict();
const customColumns = z.array(invoiceCustomColumnSchema).max(20)
  .refine(fields => unique(fields.map(f => f.id)), "Custom column IDs must be unique");

const general = z.object({
  showPartyBalance: z.boolean(), enableFreeQuantity: z.boolean(), showItemDescription: z.boolean(),
  showAlternateUnit: z.boolean(), showPhoneNumber: z.boolean(), showTimestamp: z.boolean(),
  enablePriceHistory: z.boolean(), autoApplyLuxuryForSharing: z.boolean(),
  showItemImage: z.boolean(), showPurchasePrice: z.boolean(), shareAsImage: z.boolean(),
}).strict();
const invoiceDetails = z.object({
  showPoNumber: z.boolean(), showEwayBillNumber: z.boolean(), showVehicleNumber: z.boolean(), customFields,
}).strict();
const partyDetails = z.object({ customFields }).strict();
const itemTable = z.object({ columns, customColumns }).strict();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Use a six-digit hex color").transform(v => v.toUpperCase());
const appearance = z.object({ theme: invoiceThemeSchema, sharingTheme: invoiceThemeSchema, colorDark: color, colorLight: color }).strict();
export const invoiceTermsTextSchema = z.string().max(500);
const termsOverrideShape = Object.fromEntries(INVOICE_DOCUMENT_TYPES.map(key => [key, invoiceTermsTextSchema.nullable()])) as Record<typeof INVOICE_DOCUMENT_TYPES[number], z.ZodNullable<typeof invoiceTermsTextSchema>>;
const documentOverrides = z.object(termsOverrideShape).strict();
const terms = z.object({ defaultText: invoiceTermsTextSchema, documents: documentOverrides }).strict();
const signature = z.object({ mode: z.enum(["none", "empty-space", "placeholder"]), showReceiverSignature: z.boolean() }).strict();

export const invoiceSettingsValuesSchema = z.object({
  general, invoiceDetails, partyDetails, itemTable, appearance, terms, signature,
}).strict();
export const invoiceSettingsChangesSchema = z.object({
  general: nonempty(general), invoiceDetails: nonempty(invoiceDetails), partyDetails: nonempty(partyDetails),
  itemTable: nonempty(itemTable), appearance: nonempty(appearance), signature: nonempty(signature),
  terms: z.object({ defaultText: invoiceTermsTextSchema.optional(), documents: nonempty(documentOverrides).optional() }).strict()
    .refine(v => v.defaultText !== undefined || v.documents !== undefined, "Supply terms or document overrides"),
  bankAccountId: uuidSchema.toLowerCase().nullable(), paymentQrBankAccountId: uuidSchema.toLowerCase().nullable(),
}).partial().strict().refine(v => Object.values(v).some(value => value !== undefined), "Supply at least one settings group");
export const patchInvoiceSettingsSchema = z.object({
  mutationId: uuidSchema, baseVersion: z.number().int().min(0).max(MAX_PROFILE_VERSION - 1), changes: invoiceSettingsChangesSchema,
}).strict();
export const invoiceSettingsSchema = z.object({
  businessId: uuidSchema, schemaVersion: z.literal(1), version: z.number().int().min(0).max(MAX_PROFILE_VERSION),
  updatedAt: z.string().datetime({ offset: true }).nullable(), updatedByUserId: uuidSchema.nullable(),
  values: invoiceSettingsValuesSchema,
  // Independent tenant-validated bank and UPI selectors. Media stays deferred.
  bankAccountId: uuidSchema.nullable(), paymentQrBankAccountId: uuidSchema.nullable(), signatureAsset: z.null(),
}).strict();
export const invoiceSettingsResponseSchema = z.object({ invoiceSettings: invoiceSettingsSchema }).strict();
export const invoiceSettingsCatalogsSchema = z.object({
  version: z.literal(1), documentTypes: z.array(invoiceDocumentTypeSchema),
  themes: z.array(z.object({ id: invoiceThemeSchema, label: z.string() }).strict()),
  columnKeys: z.array(z.enum(INVOICE_COLUMN_KEYS)),
  limits: z.object({ termsCharacters: z.literal(500), customFields: z.literal(20), labelCharacters: z.literal(200), defaultValueCharacters: z.literal(500) }).strict(),
  capabilities: z.object({
    settingsPersistence: z.literal(true), invoiceRendering: z.literal(false), mediaUploads: z.literal(false),
    bankSelection: z.literal(true), priceHistoryLookup: z.literal(false), customThemeEditor: z.literal(false),
    aiStyling: z.literal(false), thermalPrinting: z.literal(false), barcodePrinting: z.literal(false),
  }).strict(),
}).strict();
export const invoiceSettingsCatalogs = invoiceSettingsCatalogsSchema.parse({
  version: 1, documentTypes: [...INVOICE_DOCUMENT_TYPES], themes: INVOICE_THEMES.map(t => ({ ...t })), columnKeys: [...INVOICE_COLUMN_KEYS],
  limits: { termsCharacters: 500, customFields: 20, labelCharacters: 200, defaultValueCharacters: 500 },
  capabilities: { settingsPersistence: true, invoiceRendering: false, mediaUploads: false, bankSelection: true, priceHistoryLookup: false, customThemeEditor: false, aiStyling: false, thermalPrinting: false, barcodePrinting: false },
});
export type InvoiceSettingsValues = z.infer<typeof invoiceSettingsValuesSchema>;
export type InvoiceSettings = z.infer<typeof invoiceSettingsSchema>;
export type PatchInvoiceSettingsInput = z.infer<typeof patchInvoiceSettingsSchema>;
export type InvoiceDocumentType = z.infer<typeof invoiceDocumentTypeSchema>;

/** POS defaults, never copied from a user's company record. Returns fresh data. */
export function defaultInvoiceSettingsValues(): InvoiceSettingsValues {
  return invoiceSettingsValuesSchema.parse({
    general: { showPartyBalance: false, enableFreeQuantity: false, showItemDescription: true, showAlternateUnit: false,
      showPhoneNumber: true, showTimestamp: false, enablePriceHistory: false, autoApplyLuxuryForSharing: false,
      showItemImage: false, showPurchasePrice: false, shareAsImage: false },
    invoiceDetails: { showPoNumber: false, showEwayBillNumber: false, showVehicleNumber: false, customFields: [] },
    partyDetails: { customFields: [] },
    itemTable: { columns: INVOICE_COLUMN_KEYS.map((key, i) => ({ key, label: ["Quantity", "Price / Item", "Batch No.", "Expiry Date", "Manufacturing Date"][i], visible: i < 2 })), customColumns: [] },
    appearance: { theme: "luxury", sharingTheme: "luxury", colorDark: "#CD9D23", colorLight: "#F1E7CF" },
    terms: { defaultText: "", documents: Object.fromEntries(INVOICE_DOCUMENT_TYPES.map(key => [key, null])) },
    signature: { mode: "none", showReceiverSignature: false },
  });
}

/** Group fields merge; arrays replace in supplied order. Omitted documents survive. */
export function mergeInvoiceSettings(current: InvoiceSettingsValues, changes: PatchInvoiceSettingsInput["changes"]): InvoiceSettingsValues {
  const merged = { ...current };
  for (const key of Object.keys(current) as (keyof InvoiceSettingsValues)[]) {
    const value = changes[key];
    if (value !== undefined) Object.assign(merged, { [key]: { ...current[key], ...value } });
  }
  if (changes.terms?.documents) merged.terms = { ...merged.terms, documents: { ...current.terms.documents, ...changes.terms.documents } };
  return invoiceSettingsValuesSchema.parse(merged);
}

/** null inherits the default; an empty string explicitly suppresses terms. */
export function resolveInvoiceTerms(values: InvoiceSettingsValues, documentType: InvoiceDocumentType): string {
  return values.terms.documents[documentType] ?? values.terms.defaultText;
}
