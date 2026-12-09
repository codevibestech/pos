import { z } from 'zod';
import { calendarDaySchema, INVOICE_SIGNATURE_IMAGE_POLICY } from './payment-preview.ts';
import { optionalContactPhoneInputSchema } from './primitives.ts';
import { bankDetailsSchema, paymentQrSchema } from './bank-accounts.ts';
import { partyPreviewDraftSchema, partyPreviewNameSchema } from './party-preview.ts';
import { defaultVoucherQuickPreferences, voucherCustomFieldsSchema, voucherCustomValueSchema, voucherItemCustomFieldsSchema, voucherQuickPreferencesSchema, voucherTrackingColumnsSchema } from './voucher-quick-settings.ts';

const money = z.number().int('Enter an amount with up to two decimal places.').safe().nonnegative();
const rate = z.number().int('Enter a rate with up to two decimal places.').min(0).max(10_000, 'Enter a rate from 0 to 100%.');
const date = z.union([z.literal(''), calendarDaySchema]);
const quantity = z.number().int('Enter a quantity with up to three decimal places.').positive('Enter a quantity greater than zero.').safe();
const text = (limit: number) => z.string().trim().max(limit);
const hsn = z.string().trim().regex(/^\d{0,8}$/, 'Use up to eight digits for HSN/SAC.');
const number = text(64).min(1, 'Enter a quotation number.');
const supplyType = z.enum(['intra', 'inter']);

export const QUOTATIONS_PATH = '/app/home/vouchers/quotation';
export const CREATE_QUOTATION_PATH = QUOTATIONS_PATH + '/create';
// Address, city, state, six-digit PIN, and three comma-space separators.
const formattedPartyAddress = text(2412);
export const quotationShippingSchema = z.object({ address: formattedPartyAddress });
export const quotationPreferencesSchema = voucherQuickPreferencesSchema.extend({ showPartyPhone: z.boolean() });

export type QuotationPreferences = z.infer<typeof quotationPreferencesSchema>;
export const defaultQuotationPreferences: QuotationPreferences = { ...defaultVoucherQuickPreferences, showPartyPhone: true };

export const quotationContactSchema = z.object({
  id: z.string().min(1),
  name: partyPreviewNameSchema,
  phone: optionalContactPhoneInputSchema,
  address: formattedPartyAddress,
  shippingAddress: formattedPartyAddress,
  creditDays: z.number().int().min(0).max(9999),
});
export const quotationDirectoryContactSchema = quotationContactSchema.extend({ details: partyPreviewDraftSchema.optional() });

export const quotationCatalogueItemSchema = z.object({
  name: text(160).min(1, 'Enter an item name.'), sku: text(100),
  unit: text(32).min(1, 'Enter a unit.'), hsn, price: money, gst: rate,
});

const discount = z.discriminatedUnion('type', [
  z.object({ type: z.literal('amount'), amountPaise: money }),
  z.object({ type: z.literal('percentage'), rateBp: rate }),
]);

const voucherDraftSchema = z.object({
  number,
  date: calendarDaySchema,
  expiresOn: date,
  party: quotationContactSchema.nullable(),
  shippingAddress: formattedPartyAddress,
  supplyType,
  lines: z.array(z.object({
    itemId: z.string().min(1), name: text(160).min(1), unit: text(32).min(1),
    description: text(500), hsn,
    customValues: z.record(voucherCustomValueSchema).optional(),
    batch: text(80), manufacturedOn: date, expiresOn: date,
    qtyMilli: quantity, ratePaise: money, gstRateBp: rate, cessRateBp: rate,
    rateIsInclusive: z.boolean(), discount,
  }).refine(line => !line.manufacturedOn || !line.expiresOn || line.expiresOn >= line.manufacturedOn, {
    path: ['expiresOn'], message: 'Expiry must be on or after manufacture.',
  })).max(100, 'Use at most 100 items.'),
  charges: z.array(z.object({
    id: z.string().min(1), name: text(80).min(1, 'Enter a charge name.'), amountPaise: money, gstRateBp: rate,
  })).max(10, 'Use at most ten charges.'),
  discount: z.object({ timing: z.enum(['before-tax', 'after-tax']), value: discount }).nullable(),
  roundOff: z.boolean(),
  manualRoundOffPaise: z.number().int('Enter a round-off amount with up to two decimal places.').safe(),
  notes: text(1500), terms: text(4000), preparedBy: text(160),
  bankDisplay: bankDetailsSchema.extend({ id: z.string().min(1), name: text(80).min(1) }).nullable().optional(),
  paymentQr: paymentQrSchema.pick({ bankAccountId: true, upiId: true, svg: true }).nullable().optional(),
  signature: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('empty') }),
    z.object({ kind: z.literal('image'), dataUrl: z.string()
      .max(Math.ceil(INVOICE_SIGNATURE_IMAGE_POLICY.maxBytes / 3) * 4 + 32)
      .regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+=*$/) }),
  ]).nullable().optional(),
  trackingColumns: voucherTrackingColumnsSchema.optional(),
  customFields: voucherCustomFieldsSchema.optional(),
  itemCustomFields: voucherItemCustomFieldsSchema.optional(),
  showPartyPhone: z.boolean().optional(),
});
const checkVoucherDraft = (value: z.infer<typeof voucherDraftSchema>, context: z.RefinementCtx) => {
  if (!value.party) context.addIssue({ code: 'custom', path: ['party'], message: 'Choose a party.' });
  if (value.expiresOn && value.expiresOn < value.date)
    context.addIssue({ code: 'custom', path: ['expiresOn'], message: 'Validity date must be on or after the quotation date.' });
};

export const quotationDraftSchema = voucherDraftSchema.extend({
  lines: voucherDraftSchema.shape.lines.min(1, 'Add at least one item.'),
}).superRefine(checkVoucherDraft);

/**
 * Saved manual-quotation content (DWP-039). The number lives on the quotation record,
 * is issued from the registered-device series and never changes, so it is not part of
 * the editable draft. Party and item IDs must name saved business records.
 */
export const quotationDocumentDraftSchema = voucherDraftSchema.omit({ number: true }).extend({
  party: quotationContactSchema.extend({ id: z.string().uuid('Choose a saved party.') }),
  lines: z.array(voucherDraftSchema.shape.lines.element.innerType().extend({ itemId: z.string().uuid('Choose a saved item.') })
    .refine(line => !line.manufacturedOn || !line.expiresOn || line.expiresOn >= line.manufacturedOn, {
      path: ['expiresOn'], message: 'Expiry must be on or after manufacture.',
    })).min(1, 'Add at least one item.').max(100, 'Use at most 100 items.'),
}).superRefine((value, context) => {
  if (value.expiresOn && value.expiresOn < value.date)
    context.addIssue({ code: 'custom', path: ['expiresOn'], message: 'Validity date must be on or after the quotation date.' });
});
export type QuotationDocumentDraft = z.infer<typeof quotationDocumentDraftSchema>;

export const salesReturnDocumentDraftSchema = voucherDraftSchema.superRefine(checkVoucherDraft);

export type QuotationContact = z.infer<typeof quotationContactSchema>;
export type QuotationDirectoryContact = z.infer<typeof quotationDirectoryContactSchema>;
export type QuotationCatalogueItem = z.infer<typeof quotationCatalogueItemSchema>;
export type QuotationDraft = z.infer<typeof quotationDraftSchema>;
