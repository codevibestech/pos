import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { BankAccount, PostedTransaction, QuotationDraft, StoreQuote } from '@pos/contracts'
import { parseScaledDecimal, sumPaise } from '@pos/domain'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { Button } from '../../components/Button.tsx'
import { FormInput } from '../../components/FormControls.tsx'
import { VoucherDocumentOptions } from './VoucherDocumentOptions.tsx'
import { RemoveButton, VoucherAmountRow, VoucherFooter, VoucherFooterSection, VoucherPricingEditor, VoucherTotalRow, voucherLinkButton, type VoucherPricing } from './VoucherPricingFields.tsx'

const paymentMethods = ['Cash', 'UPI', 'Card', 'Netbanking', 'Bank Transfer', 'Cheque'] as const
type PaymentMethod = typeof paymentMethods[number]
type Assets = Pick<QuotationDraft, 'bankDisplay' | 'paymentQr'>

/**
 * Footer for invoice edits, credit notes and online order previews, which the live invoice flow does not cover.
 * Only the credit note's note is saved; the other fields are local to this screen.
 */
export function InvoiceFooterFields({ scope, loadBankAccounts, posted, creditTotals, previewQuote, creditNoteInput, readOnlyPurchase, debitNote }: {
  readOnlyPurchase?: boolean; debitNote?: boolean
  creditNoteInput?: { note: string; onNote: (value: string) => void } | undefined
  scope: string; loadBankAccounts: () => Promise<BankAccount[]>; posted?: PostedTransaction | undefined
  creditTotals?: Pick<PostedTransaction['totals'], 'taxablePaise' | 'totalPaise'> | undefined
  previewQuote?: StoreQuote | undefined
}) {
  const [localNotes, setLocalNotes] = useState(posted?.note ?? '')
  const [terms, setTerms] = useState('')
  const [assets, setAssets] = useState<Assets>({ bankDisplay: null, paymentQr: null })
  const [pricing, setPricing] = useState<VoucherPricing>({ charges: [], discount: null, roundOff: false, roundAdjustment: '' })
  const [payments, setPayments] = useState<{ id: string; amount: string; method: PaymentMethod }[]>([{ id: 'initial', amount: '', method: 'Cash' }])
  const received = payments.reduce((sum, payment) => sum + (parseScaledDecimal(payment.amount, 2) ?? 0), 0)
  const notes = creditNoteInput ? creditNoteInput.note : localNotes
  const options = <VoucherDocumentOptions notes={notes} terms={terms} assets={assets}
    accounts={creditTotals ? undefined : { scope, list: loadBankAccounts }}
    locked={{ signature: 'Signatures are not saved on this invoice', ...(creditNoteInput && { terms: debitNote ? 'Custom terms cannot be saved on this debit note' : 'Custom terms cannot be saved on this credit note' }) }}
    change={({ notes: nextNotes, terms: nextTerms, signature: _signature, ...nextAssets }) => {
      if (nextNotes !== undefined) { setLocalNotes(nextNotes); creditNoteInput?.onNote(nextNotes) }
      if (nextTerms !== undefined) setTerms(nextTerms)
      setAssets(current => ({ ...current, ...nextAssets }))
    }} />

  if (readOnlyPurchase && posted) {
    const paid = sumPaise(posted.payments.map(payment => payment.amountPaise))
    return <VoucherFooter options={posted.note && <p className="whitespace-pre-line p-3">{posted.note}</p>}>
      <VoucherFooterSection>
        <VoucherAmountRow label="Taxable Amount" paise={posted.totals.taxablePaise} />
        <VoucherTotalRow paise={posted.totals.totalPaise} />
        <VoucherAmountRow label="Initial Amount Paid" paise={paid} />
      </VoucherFooterSection>
    </VoucherFooter>
  }
  if (previewQuote) return <VoucherFooter options={options}>
    <VoucherFooterSection>
      <VoucherAmountRow label="Delivery Charges" paise={previewQuote.deliveryPaise} />
      <VoucherAmountRow label="Taxable Amount" paise={previewQuote.taxablePaise} tone="strong" />
      <VoucherAmountRow label="GST / cess" paise={previewQuote.taxPaise} />
      <VoucherTotalRow paise={previewQuote.totalPaise} />
    </VoucherFooterSection>
  </VoucherFooter>
  if (creditTotals) return <VoucherFooter options={options}>
    <VoucherFooterSection>
      <VoucherAmountRow label={creditNoteInput ? 'Original taxable amount' : 'Taxable Amount'} paise={creditTotals.taxablePaise} tone="strong" />
      <VoucherTotalRow label={creditNoteInput ? 'Original invoice amount' : 'Total Amount'} paise={creditTotals.totalPaise} />
    </VoucherFooterSection>
  </VoucherFooter>
  return <VoucherFooter options={options}>
    <VoucherPricingEditor value={pricing} change={patch => setPricing(current => ({ ...current, ...patch }))} discountLabel="Invoice Discount"
      taxablePaise={posted?.totals.taxablePaise ?? 0} totalPaise={posted?.totals.totalPaise} />
    <VoucherFooterSection>
      <VoucherAmountRow label="Total Amount Received" paise={received} />
      {payments.map(({ id, amount, method }, index) => <div key={id} className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 rounded border border-border">
          <span className="grid place-items-center bg-bg px-2">₹</span>
          <FormInput className="min-h-9 min-w-0 flex-1 px-2" aria-label={'Payment amount ' + (index + 1)} inputMode="decimal" placeholder="0" value={amount}
            onChange={event => setPayments(rows => rows.map(row => row.id === id ? { ...row, amount: event.target.value } : row))} />
          <ActionMenu label={`Payment method ${index + 1}: ${method}`} menuWidth={190} menuHeight={230}
            triggerClassName="flex min-h-9 cursor-pointer items-center gap-2 rounded-r border-l border-border bg-bg px-2 font-medium text-ink-muted focus-visible:outline-2 focus-visible:outline-primary"
            trigger={<>{method}<ChevronDown size={14} /></>}
            menuClassName="p-0 [&>button]:rounded-none [&>button]:py-3 [&>button+button]:border-t [&>button+button]:border-border"
            actions={paymentMethods.map(option => ({
              label: option,
              onClick: () => setPayments(rows => rows.map(row => row.id === id ? { ...row, method: option } : row)),
            }))} />
        </div>
        {index > 0 && <RemoveButton label={'Remove payment ' + (index + 1)} onClick={() => setPayments(rows => rows.filter(row => row.id !== id))} />}
      </div>)}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-ink-muted"><FormInput type="checkbox" disabled /> Mark as fully paid</label>
        <Button type="button" disabled={payments.length >= 10} className={voucherLinkButton} onClick={() => setPayments(rows => [...rows, { id: crypto.randomUUID(), amount: '', method: 'Cash' }])}>+ Split Payment</Button>
      </div>
    </VoucherFooterSection>
    <VoucherFooterSection>
      <VoucherAmountRow label="Balance Amount" paise={posted ? sumPaise([posted.totals.totalPaise, -received]) : undefined} tone="balance" />
    </VoucherFooterSection>
  </VoucherFooter>
}
