import { z } from 'zod';

// Preview master-data drafts only: these are not ledger commands or payment APIs.
export const previewBankAccountNumberSchema = z.string().trim().regex(/^\d{9,34}$/, 'Bank Account Number must contain 9–34 digits.');
export const bankIfscSchema = z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Enter a valid 11-character IFSC code.');
export const previewUpiIdSchema = z.string().trim().max(200).regex(/^[^\s@]+@[^\s@]+$/, 'Enter a valid UPI ID, e.g. name@bank.');
const optionalUpiId = z.preprocess((value) => typeof value === 'string' ? value.trim() : value, z.union([z.literal(''), previewUpiIdSchema])).default('');
export const calendarDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD for the date.').refine((value) => {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Enter a valid calendar date.');
const bankText = z.string().trim().max(200);
export const bankAccountPreviewDraftSchema = z.object({
  name: bankText.min(1, 'Enter the account name.'),
  openingBalance: z.string().trim().max(16).refine((value) => value === '' || /^\d{1,13}(?:\.\d{1,2})?$/.test(value), 'Use up to 13 digits and two decimal places for the non-negative opening balance.'),
  asOfDate: calendarDaySchema, addBankDetails: z.boolean(),
  number: z.string().trim().max(34), confirmNumber: z.string().trim().max(34),
  holder: bankText, ifsc: z.string().trim().toUpperCase().max(11), bank: bankText, branch: bankText,
  upi: z.string().trim().max(200).default(''),
}).superRefine((value, ctx) => {
  if (!value.addBankDetails) return;
  const upi = optionalUpiId.safeParse(value.upi);
  if (!upi.success) ctx.addIssue({ code: 'custom', path: ['upi'], message: upi.error.issues[0]!.message });
  for (const [key, schema] of [['number', previewBankAccountNumberSchema], ['ifsc', bankIfscSchema]] as const) {
    const parsed = schema.safeParse(value[key]);
    if (!parsed.success) ctx.addIssue({ code: 'custom', path: [key], message: parsed.error.issues[0]!.message });
  }
  if (!value.confirmNumber || value.number !== value.confirmNumber) ctx.addIssue({ code: 'custom', path: ['confirmNumber'], message: 'Bank account numbers must match.' });
  for (const key of ['holder', 'bank', 'branch'] as const) if (!value[key]) ctx.addIssue({ code: 'custom', path: [key], message: 'This bank detail is required.' });
}).transform((value) => value.addBankDetails ? value : { ...value, upi: '' });
export type BankAccountPreviewDraft = z.infer<typeof bankAccountPreviewDraftSchema>;
export const invoiceBankPreviewSchema = z.object({
  id: z.string().uuid(), name: bankText.min(1), openingBalancePaise: z.number().int().nonnegative().safe(), asOfDate: calendarDaySchema,
  number: z.string(), holder: bankText, ifsc: z.string(), bank: bankText, branch: bankText,
  upi: optionalUpiId,
});
export type InvoiceBankPreview = z.infer<typeof invoiceBankPreviewSchema>;

export const PREVIEW_INVOICE_DOCUMENT_TYPES = [
  { id: 'sales', label: 'Sales Invoices' }, { id: 'credit-note', label: 'Credit Note' },
  { id: 'debit-note', label: 'Debit Note' }, { id: 'delivery-challan', label: 'Delivery Challan' },
  { id: 'proforma', label: 'Proforma Invoice' }, { id: 'purchase', label: 'Purchase Invoices' }, { id: 'purchase-return', label: 'Purchase Return' },
] as const;
export const previewInvoiceDocumentTypeSchema = z.enum(['sales', 'credit-note', 'debit-note', 'delivery-challan', 'proforma', 'purchase', 'purchase-return']);
export type PreviewInvoiceDocumentType = z.infer<typeof previewInvoiceDocumentTypeSchema>;
export const previewImageDataSchema = z.string().max(4300000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/, 'Choose a PNG or JPEG image.');
// A Payment QR selection identifies a bank account's UPI destination, not an uploaded image.
export const paymentQrPreviewSchema = z.object({ id: z.string().uuid(), label: bankText.min(1), upi: previewUpiIdSchema });
export type PaymentQrPreview = z.infer<typeof paymentQrPreviewSchema>;
export function bankAccountPaymentQrs(accounts: readonly InvoiceBankPreview[]): PaymentQrPreview[] {
  return accounts.filter((account) => previewUpiIdSchema.safeParse(account.upi).success).map((account) => ({ id: account.id, label: account.name, upi: account.upi }));
}

export const DEFAULT_IMAGE_PREVIEW_POLICY = { types: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 2 * 1024 * 1024, minWidth: 0, minHeight: 0 } as const;
export const INVOICE_SIGNATURE_IMAGE_POLICY = { types: ['image/png', 'image/jpeg'], maxBytes: 3 * 1024 * 1024, minWidth: 301, minHeight: 301 } as const;
export type PreviewImagePolicy = { types: readonly string[]; maxBytes: number; minWidth: number; minHeight: number };
export function previewImageIssue(file: { type: string; size: number; width?: number; height?: number }, policy: PreviewImagePolicy): string | null {
  if (!policy.types.includes(file.type)) return `Choose ${policy.types.map((type) => type.replace('image/', '').toUpperCase()).join(' or ')}.`;
  if (file.size > policy.maxBytes) return `Choose an image no larger than ${policy.maxBytes / (1024 * 1024)} MB.`;
  if (file.width !== undefined && file.height !== undefined && (file.width < policy.minWidth || file.height < policy.minHeight)) return `Image must be at least ${policy.minWidth} × ${policy.minHeight} pixels.`;
  return null;
}
