import test from 'node:test'
import assert from 'node:assert/strict'
import { quotationSchema } from '@pos/contracts'
import { quotationDocumentDraft, quotationInvoicePrefill, quotationRecord } from './quotationRecord.ts'
import type { InventoryItem } from '../inventory/InventoryIntegration.ts'

const id = (n: number) => '01900000-0000-7000-8000-' + String(n).padStart(12, '0')
const line = (itemId: string, discount: { type: 'amount'; amountPaise: number } | { type: 'percentage'; rateBp: number }) => ({
  itemId, name: 'Notebook', unit: 'PCS', description: '', hsn: '', batch: '', manufacturedOn: '', expiresOn: '',
  qtyMilli: 2000, ratePaise: 15000, gstRateBp: 1800, cessRateBp: 0, rateIsInclusive: false, discount,
})
const draft = {
  date: '2026-12-09', expiresOn: '', party: { id: id(2), name: 'Buyer', phone: '', address: '', shippingAddress: '', creditDays: 0 },
  shippingAddress: '', supplyType: 'intra', lines: [line(id(3), { type: 'percentage', rateBp: 1000 })],
  charges: [], discount: null, roundOff: false, manualRoundOffPaise: 0, notes: '', terms: '', preparedBy: '',
}
const at = '2026-12-09T05:30:00.000Z'
const quote = quotationSchema.parse({
  id: id(1), number: 'QTN/C1/2627/0007', deviceId: id(4), status: 'converted', version: 2, partyId: id(2), date: draft.date, expiresOn: null,
  invoiceId: id(5), draft, createdAt: at, updatedAt: at,
  versions: [1, 2].map(version => ({ version, action: version === 1 ? 'created' : 'converted', actorId: id(6), actorName: 'Owner', at, draft })),
})

test('saved quotations map to the shared record with the issued number on every version', () => {
  const record = quotationRecord(quote)
  assert.deepEqual(record.versions.map(row => [row.version, row.action, row.snapshot.draft.number]), [['1.0', 'created', quote.number], ['2.0', 'converted', quote.number]])
  assert.equal(record.invoice?.id, id(5))
  const { versions: _versions, ...summary } = quote
  assert.equal(quotationRecord({ ...summary, status: 'cancelled', invoiceId: null }).deleted, true)
  // Saved content never carries the number; a draft with an unsaved party is refused.
  assert.equal('number' in quotationDocumentDraft(record.versions[0]!.snapshot.draft), false)
  assert.throws(() => quotationDocumentDraft({ ...record.versions[0]!.snapshot.draft, party: { ...draft.party, id: 'demo-party' } }), /saved party/)
})

test('conversion carries quoted rate, tax and the calculated line discount into the invoice', () => {
  const item = { id: id(3), name: 'Notebook' } as InventoryItem
  const prefill = quotationInvoicePrefill(quote, [item])
  assert.deepEqual(prefill.lines, [{ item, quantity: 2000, quantities: {} }])
  // 10% of 2 × ₹150.00 is ₹30.00.
  assert.deepEqual(prefill.overrides[id(3)], { rate: '150.00', discount: '30.00', gst: '18.00', cess: 0, inclusive: false })
  assert.equal(prefill.totalPaise, 31860)
  assert.equal(prefill.supplyType, 'intra')
  assert.throws(() => quotationInvoicePrefill(quote, []), /no longer in inventory/)
  const twice = { ...quote, draft: { ...quote.draft, lines: [quote.draft.lines[0]!, quote.draft.lines[0]!] } }
  assert.throws(() => quotationInvoicePrefill(twice, [item]), /more than one/)
})
