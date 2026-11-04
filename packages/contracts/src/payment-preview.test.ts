import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bankAccountPreviewDraftSchema, bankAccountPaymentQrs, invoiceBankPreviewSchema, calendarDaySchema, previewImageIssue, INVOICE_SIGNATURE_IMAGE_POLICY } from './payment-preview.ts';
import { defaultInvoiceDesignerSettings, invoiceDesignerSettingsSchema } from './invoice-designer-settings.ts';

const bank = { name: '  व्यापार Account  ', openingBalance: '', asOfDate: '2026-11-03', addBankDetails: true, number: '000123456789', confirmNumber: '000123456789', holder: 'Sample Owner', ifsc: 'hdfc0000075', bank: 'Sample Bank', branch: 'Market Road' };
test('bank preview preserves leading zeroes and accepts optional blank opening balance', () => {
  const parsed = bankAccountPreviewDraftSchema.parse(bank);
  assert.equal(parsed.number, '000123456789'); assert.equal(parsed.ifsc, 'HDFC0000075'); assert.equal(parsed.name, 'व्यापार Account');
  assert.equal(bankAccountPreviewDraftSchema.safeParse({ ...bank, addBankDetails: false, number: '', confirmNumber: '', ifsc: '', holder: '', bank: '', branch: '' }).success, true);
});
test('bank details, exact amount input and real dates are validated', () => {
  for (const changes of [{ name: ' ' }, { number: 'bad' }, { confirmNumber: '999999999' }, { ifsc: 'bad' }, { holder: '' }, { bank: '' }, { branch: '' }, { openingBalance: '-1' }, { openingBalance: '0.001' }, { openingBalance: '9007199254740991' }, { asOfDate: '2026-02-30' }]) assert.equal(bankAccountPreviewDraftSchema.safeParse({ ...bank, ...changes }).success, false);
  assert.equal(calendarDaySchema.safeParse('2024-02-29').success, true);
});
test('signature image policy enforces MIME, three-megabyte limit and dimensions', () => {
  const image = { type: 'image/png', size: 3 * 1024 * 1024, width: 301, height: 301 };
  assert.equal(previewImageIssue(image, INVOICE_SIGNATURE_IMAGE_POLICY), null);
  for (const changes of [{ type: 'image/svg+xml' }, { size: image.size + 1 }, { width: 300 }, { height: 10 }]) assert.notEqual(previewImageIssue({ ...image, ...changes }, INVOICE_SIGNATURE_IMAGE_POLICY), null);
});
test('payment QR options come only from bank accounts with a valid UPI ID', () => {
  const base = { name: 'Sample account', openingBalancePaise: 0, asOfDate: '2026-11-03', number: '000123456789', holder: 'Sample', ifsc: 'HDFC0000075', bank: 'Bank', branch: 'Branch' };
  const withoutUpi = invoiceBankPreviewSchema.parse({ ...base, id: '019a4c14-0000-7000-8000-000000000001' });
  const withUpi = invoiceBankPreviewSchema.parse({ ...base, id: '019a4c14-0000-7000-8000-000000000002', upi: ' sample@bank ' });
  assert.deepEqual(bankAccountPaymentQrs([withoutUpi, withUpi]), [{ id: withUpi.id, label: withUpi.name, upi: 'sample@bank' }]);
  assert.equal(bankAccountPreviewDraftSchema.safeParse({ ...bank, upi: 'not-a-upi' }).success, false);
  assert.equal(bankAccountPreviewDraftSchema.parse({ ...bank, upi: '   ' }).upi, '');
});
test('UPI belongs to the enabled bank-details group and is omitted when switched off', () => {
  assert.equal(bankAccountPreviewDraftSchema.parse({ ...bank, upi: 'sample@bank', addBankDetails: false }).upi, '');
  assert.equal(bankAccountPreviewDraftSchema.parse({ ...bank, upi: 'unfinished-upi', addBankDetails: false }).upi, '');
  assert.equal(bankAccountPreviewDraftSchema.safeParse({ ...bank, upi: 'unfinished-upi', addBankDetails: true }).success, false);
  assert.equal(bankAccountPreviewDraftSchema.parse({ ...bank, upi: 'sample@bank', addBankDetails: true }).upi, 'sample@bank');
});
test('document terms remain separate and legacy template drafts gain empty payment defaults', () => {
  const draft = defaultInvoiceDesignerSettings(); draft.terms = 'Sales only'; draft.documentTerms.purchase = 'Purchase only';
  const parsed = invoiceDesignerSettingsSchema.parse(draft);
  assert.equal(parsed.terms, 'Sales only'); assert.equal(parsed.documentTerms.purchase, 'Purchase only');
  const { bankAccountId: _bank, paymentQrId: _qr, documentTerms: _terms, signatureSource: _source, signatureImage: _image, ...legacy } = draft;
  assert.equal(invoiceDesignerSettingsSchema.parse(legacy).bankAccountId, null);
  assert.equal(invoiceDesignerSettingsSchema.safeParse({ ...draft, signatureImage: 'https://example.test/image.png' }).success, false);
});
