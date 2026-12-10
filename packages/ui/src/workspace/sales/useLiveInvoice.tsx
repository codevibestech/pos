import { Button } from "../../components/Button.tsx";
import { definitiveWriteRejection } from '@pos/api-client'
import { useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { uuidv7 } from 'uuidv7'
import { useQuery } from '@tanstack/react-query'
import { type BankAccount, type CreateTransactionInput, type PreviewInvoiceInput, type PreviewInvoiceResponse, type OnlineQuote } from '@pos/contracts'
import { formatScaledInteger, sumPaise } from '@pos/domain'
import { toast } from '../../store/toastStore.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { invoiceDecimal, validateInvoiceDraft } from './invoiceDraft.ts'
import { QuoteField, QuoteSelect, RemoveButton, VoucherAmountRow, VoucherFooter, VoucherFooterSection, VoucherPricingEditor, voucherLinkButton, type VoucherPricing } from './VoucherPricingFields.tsx'
import { FormInput } from '../../components/FormControls.tsx'
import { VoucherDocumentOptions } from './VoucherDocumentOptions.tsx'

export type LiveInvoiceActions = {
  canWrite: boolean
  onlineQuote?: OnlineQuote
  numbering?: 'automatic'
  issue?: (input: Omit<CreateTransactionInput,'number'>) => Promise<string>
  numberPrefix: (date: string) => string | undefined
  registerDevice: () => Promise<void>
  preview: (input: PreviewInvoiceInput) => Promise<PreviewInvoiceResponse>
  post: (input: CreateTransactionInput) => Promise<string>
  onSaved: (id: string, next: boolean) => void
}
type BasicDraft = Pick<PreviewInvoiceInput, 'kind' | 'id' | 'partyId' | 'date' | 'dueDate' | 'shippingAddressId' | 'lines'>

export function useLiveInvoice(actions: LiveInvoiceActions | undefined, basic: BasicDraft, scope: string, loadBankAccounts: () => Promise<BankAccount[]>, draftIssue?: string, initialSupply: '' | 'intra' | 'inter' = '') {
  const purchase = basic.kind === 'purchase'
  const [fullyPaid, setFullyPaid] = useState(false)
  const [note, setNote] = useState('')
  const [supply, setSupply] = useState<string>(initialSupply)
  const [serial, setSerial] = useState('')
  // Charges keep an optional cess so an online order's delivery charge posts unchanged.
  const [pricing, setPricing] = useState<Omit<VoucherPricing, 'charges'> & { charges: (VoucherPricing['charges'][number] & { cess?: number })[] }>(() => {
    const delivery = actions?.onlineQuote?.deliveryCharge
    return { discount: null, roundOff: false, roundAdjustment: '', charges: delivery ? [{ id: delivery.id, name: delivery.name,
      amount: formatScaledInteger(delivery.amountPaise, 2), tax: formatScaledInteger(delivery.gstRateBp ?? 0, 2), cess: delivery.cessRateBp ?? 0 }] : [] }
  })
  const { charges, discount, roundOff, roundAdjustment } = pricing
  const [payments, setPayments] = useState<{ id: string; amount: string; mode: 'cash' | 'bank' | 'upi' | 'cheque'; bankAccountId: string }[]>([])
  const [accountsOpen, setAccountsOpen] = useState(false)
  const [error, setError] = useState('')
  const [attempted, setAttempted] = useState(false)
  const [reviewedKey,setReviewedKey]=useState('')
  const [accepted, setAccepted] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [result, setResult] = useState<{ key: string; data: PreviewInvoiceResponse }>()
  const action = useUIAction()
  const previewFlight = useRef<Promise<PreviewInvoiceResponse> | null>(null)
  const pendingPost = useRef<(Omit<CreateTransactionInput,'number'> & {number?:string}) | null>(null)
  const registrationIntent = useRef({}).current
  const key = JSON.stringify({ basic, note, supply, pricing, payments, fullyPaid, draftIssue })
  const revision = useMemo(() => ({}), [key, serial])
  const latestKey = useRef(key)
  latestKey.current = key
  const accounts = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-bank-accounts', scope], enabled: !!actions && accountsOpen, queryFn: loadBankAccounts })
  const activeAccounts = accounts.data?.filter(account => !account.archivedAt) ?? []
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const current = result?.key === key ? result.data : undefined
  const receivedPaise = sumPaise(current?.invoice.payments.map(payment => payment.amountPaise) ?? [])
  const getPreview = async () => {
    if (!actions?.canWrite) throw new Error('Only the current owner can post an invoice.')
    setAttempted(true)
    if (draftIssue) throw new Error(draftIssue)
    if (current?.canPost) return current
    if (previewFlight.current) return previewFlight.current
    const input = validateInvoiceDraft({ ...basic, note,
      ...(supply ? { supplyType: supply as 'intra' | 'inter' } : {}), roundOff,
      ...(!roundOff && roundAdjustment.replace(/^-/, '').trim() ? { manualRoundOffPaise:
        (roundAdjustment.startsWith('-') ? -1 : 1) * invoiceDecimal(roundAdjustment.replace(/^-/, ''), 2, 'Round off') } : {}),
      ...(discount ? { invoiceDiscount: discount.type === 'percentage'
        ? { type: 'percentage', timing: discount.timing, rateBp: invoiceDecimal(discount.amount, 2, 'Discount percentage') }
        : { type: 'amount', timing: discount.timing, amountPaise: invoiceDecimal(discount.amount, 2, 'Discount amount') } } : {}),
      additionalCharges: charges.map(charge => ({ id: charge.id, name: charge.name, amountPaise: invoiceDecimal(charge.amount, 2, 'Charge amount'), gstRateBp: invoiceDecimal(charge.tax, 2, 'Charge GST'), cessRateBp: charge.cess ?? 0 })),
      payments: (fullyPaid ? [] : payments).map(payment => ({ amountPaise: invoiceDecimal(payment.amount, 2, 'Payment amount'), mode: payment.mode, bankAccountId: payment.mode === 'cash' ? null : payment.bankAccountId })),
    }, today)
    setReviewedKey('')
    const requestKey = key
    const task = (async () => {
      const preview = await actions.preview(input)
      if (!fullyPaid || !preview.canPost || preview.invoice.totals.totalPaise === 0) return preview
      const payment = payments[0]
      const mode = payment?.mode ?? 'cash'
      const paidPreview = await actions.preview(validateInvoiceDraft({
        ...preview.input,
        payments: [{ mode, amountPaise: preview.invoice.totals.totalPaise, bankAccountId: mode === 'cash' ? null : payment?.bankAccountId }],
      }, today))
      if (paidPreview.canPost && sumPaise(paidPreview.input.payments.map(row => row.amountPaise)) !== paidPreview.invoice.totals.totalPaise) {
        throw new Error('The total changed while calculating the full payment. Preview the invoice again.')
      }
      return paidPreview
    })().then(data => {
      if (latestKey.current !== requestKey) throw new Error('Draft changed during preview. Preview the updated draft.')
      setResult({ key: requestKey, data })
      return data
    }).finally(() => { previewFlight.current = null })
    previewFlight.current = task
    return task
  }
  const showPreview = () => action.run(async () => {
    setError('')
    try { await getPreview(); return true } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not preview invoice.'); return false }
  })
  const save = (next = false, navigate = true) => action.run(async () => {
    setError(''); setAttempted(true)
    try {
      if (!actions?.canWrite) throw new Error('Only the current owner can post an invoice.')
      if (!pendingPost.current) {
        const prefix = actions.numberPrefix(basic.date)
        if (actions.numbering!=='automatic' && !prefix) throw new Error('Register this browser for invoice numbering first.')
        if (actions.numbering!=='automatic' && (!/^\d{1,12}$/.test(serial) || Number(serial) < 1 || !Number.isSafeInteger(Number(serial)))) throw new Error('Enter an unused positive invoice sequence (up to 12 digits).')
        if(actions.onlineQuote && (!current?.canPost || reviewedKey!==key))throw new Error('Open Preview Mode and confirm the original versus proposed invoice before saving.');
        const preview = await getPreview()
        if (!preview.canPost) throw new Error(preview.issues.map(issue => issue.message).join('\n') || 'Resolve preview issues before saving.')
        pendingPost.current = { ...preview.input, ...(actions.numbering==='automatic'?{}:{number: prefix + serial.padStart(4, '0')}), mutationId: uuidv7() }
      }
      const id = actions.numbering==='automatic' ? await actions.issue!(pendingPost.current) : await actions.post(pendingPost.current as CreateTransactionInput)
      flushSync(() => { setAccepted(true); setUncertain(false) })
      toast.success(purchase ? 'Purchase invoice saved.' : 'Sales invoice saved.')
      if (navigate) actions.onSaved(id, next)
      return true
    } catch (failure) {
      // Once sent, retain the exact identity/payload. A timeout may have committed.
      if (!uncertain && definitiveWriteRejection(failure)) { pendingPost.current = null; setUncertain(false); setResult(undefined); setReviewedKey('') }
      if (pendingPost.current) setUncertain(true)
      setError(failure instanceof Error ? failure.message : 'Could not save invoice. Retry the same save.')
      return false
    }
  }, revision)
  const busy = action.pending || accepted
  const changePayment = (id: string, patch: Partial<typeof payments[number]>) =>
    setPayments(rows => rows.map(row => row.id === id ? { ...row, ...patch } : row))
  const totals = current?.invoice.totals
  const footer = <VoucherFooter disabled={busy || uncertain} options={<VoucherDocumentOptions notes={note} terms="" assets={{}} notesMaxLength={4000}
    change={patch => { if (patch.notes !== undefined) setNote(patch.notes) }} locked={{
      terms: 'Invoice-specific terms are not accepted by the transaction API',
      bank: 'Invoice bank display uses saved Invoice Settings; transaction-level overrides are unsupported',
      qr: 'Invoice QR display uses saved Invoice Settings; transaction-level overrides are unsupported',
      signature: 'Signature assets are not supported by the current API',
    }}>
    <QuoteSelect label="Supply type" value={supply} onChange={event => setSupply(event.target.value)}>
      <option value="">Determine from saved States</option><option value="intra">Within State (CGST + SGST)</option><option value="inter">Inter State (IGST)</option>
    </QuoteSelect>
    <p className="text-xs text-ink-muted">Terms, bank display and QR follow Invoice Settings. Custom terms, signature, HSN and item-text overrides are unavailable on this invoice.</p>
  </VoucherDocumentOptions>}>
    <VoucherPricingEditor value={pricing} change={patch => setPricing(current => ({ ...current, ...patch }))} chargeLimit={20}
      discountLabel="Invoice Discount" discountPaise={current?.invoice.pricing?.invoiceDiscountPaise} roundOffLabel="Round Off Amount (₹, max 0.99)"
      taxablePaise={totals?.taxablePaise} totalPaise={totals?.totalPaise} summary={totals ? [['CGST', totals.cgstPaise], ['SGST', totals.sgstPaise],
        ['IGST', totals.igstPaise], ['Cess', totals.cessPaise], ['Round Off', totals.roundOffPaise]] : []} />
    <VoucherFooterSection>
      <VoucherAmountRow label={purchase ? 'Total Amount Paid' : 'Total Amount Received'} paise={current ? receivedPaise : undefined} />
      {payments.map((payment, index) => {
        const suffix = payments.length > 1 ? ' for payment ' + (index + 1) : ''
        return <div key={payment.id} className="voucher-payment-row">
          {payments.length > 1 && <strong>Payment {index + 1}</strong>}
          <QuoteField label={purchase ? 'Amount paid (₹)' : 'Amount received (₹)'} aria-label={(purchase ? 'Amount paid' : 'Amount received') + suffix} inputMode="decimal" disabled={fullyPaid} value={fullyPaid ? current ? formatScaledInteger(receivedPaise, 2) : '' : payment.amount}
            onChange={event => changePayment(payment.id, { amount: event.target.value })} />
          <QuoteSelect label="Payment method" aria-label={'Payment method' + suffix} value={payment.mode} onChange={event => {
            setAccountsOpen(true); changePayment(payment.id, { mode: event.target.value as typeof payment.mode, bankAccountId: '' })
          }}>{(['cash', 'bank', 'upi', 'cheque'] as const).map(mode => <option key={mode} value={mode}>{mode === 'upi' ? 'UPI' : mode[0]!.toUpperCase() + mode.slice(1)}</option>)}</QuoteSelect>
          <RemoveButton label={payments.length > 1 ? 'Remove payment ' + (index + 1) : 'Remove payment'} onClick={() => { setPayments(rows => rows.filter(row => row.id !== payment.id)); setFullyPaid(false) }} />
          {payment.mode !== 'cash' && <div className="voucher-payment-bank"><QuoteSelect label="Bank account" aria-label={'Bank account' + suffix} value={payment.bankAccountId}
            onChange={event => changePayment(payment.id, { bankAccountId: event.target.value })}>
            <option value="">Select active account</option>{activeAccounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
          </QuoteSelect></div>}
        </div>
      })}
      {accountsOpen && (accounts.isError || accounts.isPaused) && <p role="alert">Could not load bank accounts. <Button type="button" className={voucherLinkButton} onClick={() => { void accounts.refetch() }}>Retry</Button></p>}
      <Button type="button" className={voucherLinkButton + ' justify-self-start'} disabled={fullyPaid || !!actions?.onlineQuote || payments.length >= 10} onClick={() => setPayments(rows => [...rows, { id: crypto.randomUUID(), amount: '', mode: 'cash', bankAccountId: '' }])}>+ Add / Split Payment</Button>
      {purchase && <label className="flex w-fit items-center gap-2">
        <FormInput type="checkbox" checked={fullyPaid} disabled={payments.length > 1}
          onChange={event => {
            setFullyPaid(event.target.checked)
            if (event.target.checked && !payments.length) setPayments([{ id: uuidv7(), amount: '', mode: 'cash', bankAccountId: '' }])
            else if (!event.target.checked && !payments[0]?.amount.trim()) setPayments([])
          }} />Mark as fully paid
      </label>}
      <p className="text-xs text-ink-muted">{actions?.onlineQuote ? 'Online conversion has no inline collection. Record actual receipt through Payment In after the invoice is saved.' : 'Leave payments empty for unpaid invoices. Payments must be positive and cannot exceed the invoice total.'}</p>
    </VoucherFooterSection>
    <VoucherFooterSection>
      <VoucherAmountRow label="Balance Amount" paise={totals ? sumPaise([totals.totalPaise, -receivedPaise]) : undefined} tone="balance" />
      <div aria-live="polite" className="grid gap-1">{current ? <>
        {current.issues.map((issue, index) => <p key={index} role="alert" className="text-danger">{issue.message}</p>)}
        {current.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
      </> : <p className="text-ink-muted">Preview to calculate final taxes, pricing and stock checks.</p>}</div>
    </VoucherFooterSection>
  </VoucherFooter>
  return { reviewed:reviewedKey===key, setReviewed:(value:boolean)=>setReviewedKey(value?key:''), footer, save, showPreview, current, error, attempted, busy, uncertain, accepted, serial, setSerial,
    register: () => action.run(async () => { try { await actions?.registerDevice(); setError(''); return true } catch (failure) { setError(failure instanceof Error ? failure.message : 'Device registration failed.'); return false } }, registrationIntent),
    dirty: !accepted && (!!basic.partyId || basic.lines.length > 0 || !!note || charges.length > 0 || payments.length > 0 || !!discount || roundOff || !!roundAdjustment || !!supply || !!serial),
  }
}
