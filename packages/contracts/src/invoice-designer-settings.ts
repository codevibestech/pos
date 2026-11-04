// Local preview designer contract; not the persisted invoice-settings API shape.
import { z } from 'zod';
import { previewInvoiceDocumentTypeSchema, previewImageDataSchema } from './payment-preview.ts';

export const INVOICE_SECTIONS = ['style', 'print', 'business', 'invoice', 'party', 'items', 'miscellaneous'] as const;
export type InvoiceSettingsSection = typeof INVOICE_SECTIONS[number];
export const INVOICE_FONTS = ['System', 'Serif', 'Monospace'] as const;
export const INVOICE_COLORS = ['#111827', '#3f6212', '#0369a1', '#7e22ce', '#b91c1c', '#6254c7', '#b58a20', '#b45309'] as const;
export const invoiceFieldStyleSchema = z.object({
  size: z.number().int().min(8).max(18), bold: z.boolean(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a six-digit hex color.'),
  align: z.enum(['left', 'center', 'right']),
});
export const INVOICE_FIELD_CATALOG = [
  ['business', 'company', 'Company name', true], ['business', 'slogan', 'Slogan', false],
  ['business', 'phone', 'Phone', true], ['business', 'address', 'Address', true], ['business', 'email', 'Email', true],
  ['business', 'gstin', 'GSTIN', true], ['business', 'pan', 'PAN', false],
  ['business', 'extra', 'Additional business details', true],
  ['invoice', 'title', 'Tax Invoice', true], ['invoice', 'copy', 'Original for recipient', true],
  ['invoice', 'number', 'Invoice No.', true], ['invoice', 'date', 'Invoice Date', true], ['invoice', 'due', 'Due Date', true],
  ['invoice', 'time', 'Time', false], ['invoice', 'po', 'PO Number', false], ['invoice', 'eway', 'E-way Bill Number', false], ['invoice', 'vehicle', 'Vehicle Number', false],
  ['party', 'name', 'Bill To', true], ['party', 'address', 'Billing Address', true], ['party', 'phone', 'Mobile', true],
  ['party', 'gstin', 'GSTIN', true], ['party', 'ship', 'Ship To', true], ['party', 'balance', 'Party Balance', false],
  ['items', 'serial', 'No.', true], ['items', 'name', 'Items', true], ['items', 'hsn', 'HSN/SAC', true],
  ['items', 'qty', 'Quantity', true], ['items', 'rate', 'Price/Item', true], ['items', 'discount', 'Discount', true],
  ['items', 'tax', 'Tax', true], ['items', 'total', 'Total', true], ['items', 'batch', 'Batch No.', false],
  ['items', 'expiry', 'Expiry Date', false], ['items', 'manufactured', 'Mfg Date', false],
  ['items', 'free', 'Free Quantity', false], ['items', 'alternate', 'Alternate Unit', false],
  ['miscellaneous', 'notes', 'Notes', true], ['miscellaneous', 'taxable', 'Taxable Amount', true],
  ['miscellaneous', 'cgst', 'CGST', true], ['miscellaneous', 'sgst', 'SGST', true], ['miscellaneous', 'grand', 'Grand Total', true],
  ['miscellaneous', 'words', 'Amount in words', true],
  ['miscellaneous', 'received', 'Received Amount', false], ['miscellaneous', 'due', 'Balance Due', false],
  ['miscellaneous', 'terms', 'Terms & Conditions', true], ['miscellaneous', 'receiver', 'Receiver signature', false],
] as const;
const fieldSchema = z.object({
  id: z.string().min(1), section: z.enum(INVOICE_SECTIONS), label: z.string().trim().min(1, 'Enter a label.').max(50),
  visible: z.boolean(), custom: z.boolean(), kind: z.enum(['text', 'number', 'date']),
  width: z.number().int().min(1).max(4).default(1),
  style: invoiceFieldStyleSchema.nullable(),
});
export const invoiceDesignerSettingsSchema = z.object({
  font: z.enum(INVOICE_FONTS), textSize: z.number().int().min(8).max(18),
  color: invoiceFieldStyleSchema.shape.color, layout: z.enum(['stacked', 'split', 'compact']),
  spacing: z.enum(['compact', 'medium', 'comfortable']),
  margins: z.object({ top: z.number().int().min(0).max(30), bottom: z.number().int().min(0).max(30), left: z.number().int().min(0).max(30), right: z.number().int().min(0).max(30) }),
  header: z.string().trim().max(200), footer: z.string().trim().max(200), watermark: z.string().trim().max(60),
  headerEnabled: z.boolean(), footerEnabled: z.boolean(), watermarkEnabled: z.boolean(),
  logo: z.boolean(), logoSize: z.number().int().min(12).max(40), signature: z.boolean(),
  slogan: z.string().trim().max(120), description: z.boolean(), priceHistory: z.boolean(),
  regionStyle: z.object({ background: invoiceFieldStyleSchema.shape.color, border: z.enum(['none', 'thin', 'strong']) }),
  terms: z.string().trim().max(2000), fields: z.array(fieldSchema).max(INVOICE_FIELD_CATALOG.length + 30),
  documentTerms: z.record(previewInvoiceDocumentTypeSchema, z.string().trim().max(2000)).default({}),
  bankAccountId: z.string().uuid().nullable().default(null), paymentQrId: z.string().uuid().nullable().default(null),
  signatureSource: z.enum(['business', 'upload']).default('business'), signatureImage: previewImageDataSchema.nullable().default(null),
}).superRefine((value, ctx) => {
  const ids = new Set<string>();
  const labels = new Set<string>();
  for (const [index, field] of value.fields.entries()) {
    if (ids.has(field.id)) ctx.addIssue({ code: 'custom', path: ['fields', index, 'label'], message: 'Duplicate field identity.' });
    ids.add(field.id);
    if (!field.custom && !INVOICE_FIELD_CATALOG.some(([section, id]) => field.id === `${section}.${id}` && field.section === section)) ctx.addIssue({ code: 'custom', path: ['fields', index, 'label'], message: 'Unknown built-in field.' });
    const key = `${field.section}:${field.label.toLowerCase()}`;
    if (labels.has(key)) ctx.addIssue({ code: 'custom', path: ['fields', index, 'label'], message: 'Use a unique label in this section.' });
    labels.add(key);
    if (field.custom && !['invoice', 'party', 'items'].includes(field.section)) ctx.addIssue({ code: 'custom', path: ['fields', index, 'label'], message: 'Custom fields belong to invoice, party or items.' });
  }
  for (const [section, id] of INVOICE_FIELD_CATALOG) {
    const field = value.fields.find((candidate) => candidate.id === `${section}.${id}`);
    if (!field || field.section !== section || field.custom) ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Built-in fields must be preserved.' });
  }
  for (const section of ['invoice', 'party', 'items']) if (value.fields.filter((f) => f.custom && f.section === section).length > 10) ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Maximum 10 custom fields per section.' });
  if (!value.fields.find((f) => f.id === 'items.name')?.visible) ctx.addIssue({ code: 'custom', path: ['fields'], message: 'Item name must remain visible.' });
});
export type InvoiceDesignerSettings = z.infer<typeof invoiceDesignerSettingsSchema>;
export type InvoiceSettingField = InvoiceDesignerSettings['fields'][number];
export function defaultInvoiceDesignerSettings(): InvoiceDesignerSettings {
  return { font: 'System', textSize: 10, color: '#6254c7', layout: 'split', spacing: 'medium',
    margins: { top: 12, bottom: 12, left: 12, right: 12 }, header: '', footer: 'Thank you for your business.', watermark: 'SAMPLE',
    headerEnabled: false, footerEnabled: true, watermarkEnabled: false,
    logo: true, logoSize: 24, signature: true, slogan: '', description: true, priceHistory: false,
    terms: 'Payment is due within 30 days. Please quote the invoice number when making payment.', regionStyle: { background: '#ffffff', border: 'none' },
    documentTerms: {}, bankAccountId: null, paymentQrId: null, signatureSource: 'business', signatureImage: null,
    fields: INVOICE_FIELD_CATALOG.map(([section, id, label, visible]) => ({ id: `${section}.${id}`, section, label, visible, custom: false, kind: 'text', style: null, width: section === 'items' && id === 'name' ? 3 : 1 })),
  };
}
