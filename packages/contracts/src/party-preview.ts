import { z } from 'zod';
import { optionalContactPhoneInputSchema, gstinSchema, panNumberSchema, pincodeSchema } from './primitives.ts';
import { previewBankAccountNumberSchema, bankIfscSchema, calendarDaySchema, previewUpiIdSchema } from './payment-preview.ts';

// UI draft validation only. These schemas do not define a party API or ledger command.
const text = z.string().trim().max(200, 'Use no more than 200 characters.');
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => typeof value === 'string' ? value.trim() : value, z.union([z.literal(''), schema]));
export const partyGstinSchema = z.string().trim().toUpperCase().refine((value) => gstinSchema.safeParse(value).success && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value), 'Enter a valid 15-character GSTIN.');
const bankAccount = optional(previewBankAccountNumberSchema);
const ifscCode = optional(bankIfscSchema);
const upiId = optional(previewUpiIdSchema);
const dateOfBirth = optional(calendarDaySchema);
export const partyAddressDraftSchema = z.object({
  address: z.string().trim().max(2000), pincode: optional(pincodeSchema),
  state: text, city: text,
});
export const shippingAddressDraftSchema = partyAddressDraftSchema.extend({
  id: z.string().uuid().optional(), isDefault: z.boolean().optional(),
  name: text.min(1, 'Enter the shipping name.'),
  address: z.string().trim().min(1, 'Enter the shipping address.').max(2000),
});
const amountText = z.string().trim().max(20).regex(/^\d+(?:\.\d{1,2})?$/, 'Use a non-negative amount with up to two decimal places.');
export const MAX_PARTY_SHIPPING_ADDRESSES = 20;
export const MAX_PARTY_CUSTOM_FIELDS = 20;
export const partyPreviewNameSchema = text.min(1, 'Enter the party name.');
export const partyPreviewDraftSchema = z.object({
  type: z.enum(['Customer', 'Supplier']), category: text,
  name: partyPreviewNameSchema, phone: optionalContactPhoneInputSchema,
  gstin: optional(partyGstinSchema), pan: optional(panNumberSchema),
  email: optional(z.string().trim().max(254).email('Enter a valid email.')),
  openingBalance: amountText, openingDirection: z.enum(['collect', 'pay']), openingAsOfDate: optional(calendarDaySchema).optional(),
  billing: partyAddressDraftSchema, shipping: z.array(shippingAddressDraftSchema).max(MAX_PARTY_SHIPPING_ADDRESSES),
  creditPeriod: z.string().regex(/^\d{1,4}$/, 'Enter a whole-number credit period.'), creditUnit: z.enum(['days', 'weeks', 'months']).default('days'), creditLimit: z.union([z.literal(''), amountText]),
  customValues: z.record(z.string().max(2000)).default({}),
  contactName: text, dateOfBirth,
  bankNumber: bankAccount, bankConfirm: z.string().trim().max(34),
  ifsc: ifscCode, accountHolder: text, bankName: text, branchName: text, upi: upiId,
}).superRefine((value, context) => {
  const hasBank = [value.bankNumber, value.bankConfirm, value.ifsc, value.accountHolder, value.bankName, value.branchName, value.upi].some(Boolean);
  if (hasBank && !value.bankNumber) context.addIssue({ code: 'custom', path: ['bankNumber'], message: 'Enter the bank account number.' });
  if (hasBank && (!value.bankConfirm || value.bankNumber !== value.bankConfirm)) context.addIssue({ code: 'custom', path: ['bankConfirm'], message: 'Bank account numbers must match.' });
});
export type PartyPreviewDraft = z.infer<typeof partyPreviewDraftSchema>;
export type PartyAddressDraft = z.infer<typeof partyAddressDraftSchema>;
export type ShippingAddressDraft = z.infer<typeof shippingAddressDraftSchema>;

/** The caller supplies its calendar day. Shared validation reads no clock. */
export function partyDateOfBirthIssue(dateOfBirth: string | null | undefined, today: string) {
  return dateOfBirth && dateOfBirth > today ? 'Date of birth cannot be in the future.' : null;
}


export const partyDraftSchemaForDate = (today: string) => partyPreviewDraftSchema.superRefine((value, context) => {
  const message = partyDateOfBirthIssue(value.dateOfBirth, today);
  if (message) context.addIssue({ code: 'custom', path: ['dateOfBirth'], message });
});

export const partyCategoryNameSchema = text.min(1, 'Enter a category name.');
export const partyCategoryDraftSchema = z.object({ name: partyCategoryNameSchema });
export const partyCustomFieldDefinitionsSchema = z.array(z.object({ id: z.string().min(1), name: text.min(1, 'Enter the field name.') }))
  .max(MAX_PARTY_CUSTOM_FIELDS).superRefine((fields, context) => {
    const names = new Set<string>(); const ids = new Set<string>();
    fields.forEach((field, index) => {
      const key = field.name.toLowerCase();
      if (names.has(key) || ids.has(field.id)) context.addIssue({ code: 'custom', path: [index, 'name'], message: 'Field names must be unique.' });
      names.add(key); ids.add(field.id);
    });
  });
export const partySettingsPreviewSchema = z.object({
  milestonesEnabled: z.boolean(), milestoneTemplate: z.enum(['thanks', 'together', 'achievement']),
  birthdayEnabled: z.boolean(), birthdayTemplate: z.enum(['smiles', 'journey', 'business']),
  customFields: partyCustomFieldDefinitionsSchema,
});
export type PartySettingsPreview = z.infer<typeof partySettingsPreviewSchema>;

// Display names only; no GST state-code mapping or address verification.
export const PARTY_STATE_OPTIONS = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar',
  'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa',
  'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka',
  'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu',
  'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
].map((label) => ({ id: label, label }));
