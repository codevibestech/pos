import { z } from 'zod';
import { INDUSTRY_TYPES } from './businesses.catalogs.ts';
import { partyCustomFieldDefinitionsSchema } from './party-preview.ts';

export const VOUCHER_TRACKING_COLUMNS = [['batch', 'Batch No.'], ['expiresOn', 'Exp. Date'], ['manufacturedOn', 'Mfg Date']] as const;
export const MAX_VOUCHER_CUSTOM_FIELDS = 10;
const label = z.string().trim().min(1, 'Enter a field name.').max(64);
export const voucherCustomValueSchema = z.string().trim().max(240);
const id = z.string().min(1);
export const voucherCustomFieldsSchema = z.array(z.object({ id, label, value: voucherCustomValueSchema })).max(MAX_VOUCHER_CUSTOM_FIELDS);
export const voucherItemCustomFieldsSchema = z.array(z.object({ id, label, visible: z.boolean() })).max(MAX_VOUCHER_CUSTOM_FIELDS);
export const voucherTrackingColumnsSchema = z.object({ batch: z.boolean(), expiresOn: z.boolean(), manufacturedOn: z.boolean() });

export const voucherNumberingSchema = z.object({
    prefix: z.string().trim().max(50),
    sequence: z.string().trim().regex(/^\d{1,12}$/, 'Enter a sequence of up to 12 digits.')
      .refine(value => Number(value) > 0, 'Enter a sequence greater than zero.'),
}).nullable();

export const voucherQuickPreferencesSchema = z.object({
  industry: z.string().refine(value => value === '' || INDUSTRY_TYPES.some(type => type.id === value), 'Choose an industry type.'),
  numbering: voucherNumberingSchema,
  trackingColumns: voucherTrackingColumnsSchema,
  customFields: voucherCustomFieldsSchema,
  itemCustomFields: voucherItemCustomFieldsSchema.default([]),
});

export const voucherQuickSettingsSchema = voucherQuickPreferencesSchema.extend({
  partyFields: partyCustomFieldDefinitionsSchema,
  number: z.string().trim().min(1, 'Enter a document number.').max(64).optional(),
  supplyType: z.enum(['intra', 'inter']).optional(),
  showPartyPhone: z.boolean().optional(),
});

export type VoucherQuickSettingsDraft = z.infer<typeof voucherQuickSettingsSchema>;
export const defaultVoucherQuickPreferences: z.infer<typeof voucherQuickPreferencesSchema> = {
  industry: 'electronics', numbering: null, customFields: [], itemCustomFields: [],
  trackingColumns: { batch: true, expiresOn: true, manufacturedOn: true },
};
