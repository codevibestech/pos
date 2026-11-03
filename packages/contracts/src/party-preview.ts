import { z } from 'zod';
import { contactPhoneSchema, gstinSchema, panNumberSchema, pincodeSchema } from './primitives.ts';

// UI draft validation only. These schemas do not define a party API or ledger command.
const text = z.string().trim().max(200, 'Use no more than 200 characters.');
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => typeof value === 'string' ? value.trim() : value, z.union([z.literal(''), schema]));
const optionalPhone = optional(contactPhoneSchema);
const partyPan = z.string().trim().toUpperCase().refine((value) => panNumberSchema.safeParse(value).success, 'Enter a valid PAN, e.g. ABCDE1234F.');
const partyGstin = z.string().trim().toUpperCase().refine((value) => gstinSchema.safeParse(value).success && /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(value), 'Enter a valid 15-character GSTIN.');
const bankAccount = optional(z.string().trim().regex(/^\d{9,34}$/, 'Bank Account Number must contain 9–34 digits.'));
const ifscCode = optional(z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid 11-character IFSC code.'));
const upiId = optional(z.string().trim().max(200).regex(/^[^\s@]+@[^\s@]+$/, 'Enter a valid UPI ID, e.g. name@bank.'));
const dateOfBirth = optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD for the date.').refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a valid calendar date.'));
export const partyAddressDraftSchema = z.object({
  address: z.string().trim().max(2000), pincode: optional(pincodeSchema),
  state: text, city: text,
});
export const shippingAddressDraftSchema = partyAddressDraftSchema.extend({
  name: text.min(1, 'Enter the shipping name.'),
  address: z.string().trim().min(1, 'Enter the shipping address.').max(2000),
});
const amountText = z.string().trim().max(15).regex(/^\d+(?:\.\d{1,2})?$/, 'Use a non-negative amount with up to two decimal places.');
export const partyPreviewDraftSchema = z.object({
  type: z.enum(['Customer', 'Supplier']), category: text,
  name: text.min(1, 'Enter the party name.'), phone: optionalPhone,
  gstin: optional(partyGstin), pan: optional(partyPan),
  email: optional(z.string().trim().max(254).email('Enter a valid email.')),
  openingBalance: amountText, openingDirection: z.enum(['collect', 'pay']),
  billing: partyAddressDraftSchema, shipping: z.array(shippingAddressDraftSchema).max(20),
  creditPeriod: z.string().regex(/^\d{1,4}$/, 'Enter a whole-number credit period.'), creditUnit: z.enum(['days', 'weeks', 'months']).default('days'), creditLimit: amountText,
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

/** The caller supplies its local calendar day; shared validation reads no clock. */
export const partyDraftSchemaForDate = (today: string) => partyPreviewDraftSchema.superRefine((value, context) => {
  if (value.dateOfBirth && value.dateOfBirth > today) context.addIssue({ code: 'custom', path: ['dateOfBirth'], message: 'Date of birth cannot be in the future.' });
});

export const partyCategoryNameSchema = text.min(1, 'Enter a category name.');
export const partyCategoryDraftSchema = z.object({ name: partyCategoryNameSchema });
export const partySettingsPreviewSchema = z.object({
  milestonesEnabled: z.boolean(), milestoneTemplate: z.enum(['thanks', 'together', 'achievement']),
  birthdayEnabled: z.boolean(), birthdayTemplate: z.enum(['smiles', 'journey', 'business']),
  customFields: z.array(z.object({ id: z.string().min(1), name: text.min(1, 'Enter the field name.') })).max(20),
}).superRefine((value, context) => {
  const names = new Set<string>(); const ids = new Set<string>();
  value.customFields.forEach((field, index) => {
    const key = field.name.toLowerCase();
    if (names.has(key) || ids.has(field.id)) context.addIssue({ code: 'custom', path: ['customFields', index, 'name'], message: 'Field names must be unique.' });
    names.add(key); ids.add(field.id);
  });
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
