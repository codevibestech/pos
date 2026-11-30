import test from 'node:test'
import assert from 'node:assert/strict'
import { invoiceDecimal, invoiceUnitIssue, validateInvoiceDraft } from './invoiceDraft.ts'

const id = '01900000-0000-7000-8000-000000000001'
const input = { id, partyId: id, kind: 'sale' as const, date: '2026-11-28', lines: [{ id, itemId: id, qtyMilli: 1000 }] }
test('invoice draft validation rejects invalid dates, unsupported precision, negative money and conflicting adjustments', () => {
  assert.equal(invoiceDecimal('0', 2, 'Price'), 0)
  for (const value of ['1.234', '-1', '1e3', '']) assert.throws(() => invoiceDecimal(value, 2, 'Price'))
  assert.throws(() => validateInvoiceDraft({ ...input, date: '2026-02-30' }, '2026-11-28'))
  assert.throws(() => validateInvoiceDraft({ ...input, date: '2026-11-29' }, '2026-11-28'), /future/)
  assert.throws(() => validateInvoiceDraft({ ...input, dueDate: '2026-11-27' }, '2026-11-28'), /precede/)
  assert.throws(() => validateInvoiceDraft({ ...input, roundOff: true, manualRoundOffPaise: 1 }, '2026-11-28'), /round off/)
  assert.throws(() => validateInvoiceDraft({ ...input, lines: [{ ...input.lines[0]!, discountPaise: 1 }], invoiceDiscount: { timing: 'before-tax', type: 'amount', amountPaise: 1 } }, '2026-11-28'), /item discounts/)
  assert.throws(() => validateInvoiceDraft({ ...input, payments: [{ mode: 'upi', amountPaise: 1, bankAccountId: null }] }, '2026-11-28'))
  assert.equal(validateInvoiceDraft(input, '2026-11-28').lines[0]!.ratePaise, undefined)
})

test('alternative-unit validation requires exact agreement with selected primary stock', () => {
  assert.equal(invoiceUnitIssue('2', 500, 1000, 'Item'), undefined)
  assert.match(invoiceUnitIssue('1', 500, 1000, 'Item')!, /match/)
  for (const text of ['0', '', '0.001', '1.2345']) assert.ok(invoiceUnitIssue(text, 1, 1000, 'Item'))
})
