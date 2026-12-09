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
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { invoiceDecimal, validateInvoiceDraft } from './invoiceDraft.ts'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'
import { AddVoucherChargeButton, VoucherAmountSummary, VoucherRoundOffFields } from './VoucherPricingFields.tsx'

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
type BasicDraft = Pick<PreviewInvoiceInput, 'id' | 'partyId' | 'date' | 'dueDate' | 'shippingAddressId' | 'lines'>

export function useLiveInvoice(actions: LiveInvoiceActions | undefined, basic: BasicDraft, scope: string, loadBankAccounts: () => Promise<BankAccount[]>, draftIssue?: string, initialSupply: '' | 'intra' | 'inter' = '') {
  const [note, setNote] = useState('')
  const [supply, setSupply] = useState<string>(initialSupply)
  const [serial, setSerial] = useState('')
  const [roundOff, setRoundOff] = useState(false)
  const [manual, setManual] = useState('')
  const [negative, setNegative] = useState(false)
  const [discount, setDiscount] = useState({ type: '', timing: 'after-tax', value: '' })
  const [charges, setCharges] = useState<{ id: string; name: string; amount: string; tax: string; cess?: number }[]>(()=>actions?.onlineQuote?.deliveryCharge ? [{id:actions.onlineQuote.deliveryCharge.id,name:actions.onlineQuote.deliveryCharge.name,amount:formatScaledInteger(actions.onlineQuote.deliveryCharge.amountPaise,2),tax:formatScaledInteger(actions.onlineQuote.deliveryCharge.gstRateBp??0,2),cess:actions.onlineQuote.deliveryCharge.cessRateBp??0}]:[])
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
  const key = JSON.stringify({ basic, note, supply, roundOff, manual, negative, discount, charges, payments, draftIssue })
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
    const input = validateInvoiceDraft({ ...basic, kind: 'sale', note,
      ...(supply ? { supplyType: supply as 'intra' | 'inter' } : {}), roundOff,
      ...(!roundOff && manual.trim() ? { manualRoundOffPaise: (negative ? -1 : 1) * invoiceDecimal(manual, 2, 'Round off') } : {}),
      ...(discount.type ? { invoiceDiscount: discount.type === 'percentage'
        ? { type: 'percentage', timing: discount.timing as 'before-tax' | 'after-tax', rateBp: invoiceDecimal(discount.value, 2, 'Discount percentage') }
        : { type: 'amount', timing: discount.timing as 'before-tax' | 'after-tax', amountPaise: invoiceDecimal(discount.value, 2, 'Discount amount') } } : {}),
      additionalCharges: charges.map(charge => ({ id: charge.id, name: charge.name, amountPaise: invoiceDecimal(charge.amount, 2, 'Charge amount'), gstRateBp: invoiceDecimal(charge.tax, 2, 'Charge GST'), cessRateBp: charge.cess ?? 0 })),
      payments: payments.map(payment => ({ amountPaise: invoiceDecimal(payment.amount, 2, 'Payment amount'), mode: payment.mode, bankAccountId: payment.mode === 'cash' ? null : payment.bankAccountId })),
    }, today)
    setReviewedKey('')
    const requestKey = key
    const task = actions.preview(input).then(data => {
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
      toast.success('Sales invoice saved.')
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
  const footer = <fieldset disabled={busy || uncertain} className="sales-invoice-footer grid gap-3 border-t border-border p-3 md:grid-cols-2">
    <div className="grid content-start gap-3">
      <label className="grid gap-1 text-sm">Notes<FormTextarea className={workspaceField} maxLength={4000} value={note} onChange={event => setNote(event.target.value)} /></label>
      <Button type="button" className={workspaceButton} disabled title="Invoice-specific terms are not accepted by the transaction API">Add Terms &amp; Conditions</Button>
      <Button type="button" className={workspaceButton} disabled title="Invoice bank display uses saved Invoice Settings; transaction-level overrides are unsupported">Add Bank Account</Button>
      <Button type="button" className={workspaceButton} disabled title="Invoice QR display uses saved Invoice Settings; transaction-level overrides are unsupported">Add Payment QR</Button>
      <label className="grid gap-1 text-sm">Supply type<FormSelect className={workspaceField} value={supply} onChange={event => setSupply(event.target.value)}><option value="">Determine from saved States</option><option value="intra">Within State (CGST + SGST)</option><option value="inter">Inter State (IGST)</option></FormSelect></label>
      <p className="text-xs text-ink-muted">Terms, bank display and QR follow Invoice Settings. Custom terms, signature, HSN and item-text overrides are unavailable on this invoice.</p>
      <Button type="button" className={workspaceButton} disabled title="Signature assets are not supported by the current API">+ Add Signature</Button>
    </div>
    <div className="grid content-start gap-3">
      {charges.map((charge, index) => <div key={charge.id} className="invoice-charge-row"><label>Charge name {index + 1}<FormInput className={workspaceField + ' w-full'} maxLength={100} value={charge.name} onChange={event => setCharges(rows => rows.map(row => row.id === charge.id ? { ...row, name: event.target.value } : row))} /></label><label>Amount (₹)<FormInput className={workspaceField + ' w-full'} inputMode="decimal" value={charge.amount} onChange={event => setCharges(rows => rows.map(row => row.id === charge.id ? { ...row, amount: event.target.value } : row))} /></label><label>GST %<FormInput className={workspaceField + ' w-full'} inputMode="decimal" value={charge.tax} onChange={event => setCharges(rows => rows.map(row => row.id === charge.id ? { ...row, tax: event.target.value } : row))} /></label><Button type="button" onClick={() => setCharges(rows => rows.filter(row => row.id !== charge.id))}>Remove charge {index + 1}</Button></div>)}
      <AddVoucherChargeButton count={charges.length} limit={20} onAdd={() => setCharges(rows => [...rows, { id: uuidv7(), name: '', amount: '', tax: '0' }])} />
      <div className="invoice-discount-row"><label>Discount<FormSelect className={workspaceField} value={discount.type} onChange={event => setDiscount(row => ({ ...row, type: event.target.value }))}><option value="">None</option><option value="percentage">Percentage</option><option value="amount">Amount (₹)</option></FormSelect></label>{discount.type && <><label>Timing<FormSelect className={workspaceField} value={discount.timing} onChange={event => setDiscount(row => ({ ...row, timing: event.target.value }))}><option value="after-tax">After Tax</option><option value="before-tax">Before Tax</option></FormSelect></label><label>Discount value<FormInput className={workspaceField} inputMode="decimal" value={discount.value} onChange={event => setDiscount(row => ({ ...row, value: event.target.value }))} /></label></>}</div>
      <VoucherRoundOffFields automatic={roundOff} negative={negative} amount={manual} amountLabel="Round Off Amount (₹, max 0.99)"
        onAutomaticChange={setRoundOff} onNegativeChange={setNegative} onAmountChange={setManual} />
      {payments.map((payment, index) => <div key={payment.id} className="invoice-payment-row">{payments.length > 1 && <strong className="invoice-payment-heading">Payment {index + 1}</strong>}<label>Amount received (₹)<FormInput aria-label={payments.length > 1 ? 'Amount received for payment ' + (index + 1) : 'Amount received'} className={workspaceField} inputMode="decimal" value={payment.amount} onChange={event => setPayments(rows => rows.map(row => row.id === payment.id ? { ...row, amount: event.target.value } : row))} /></label><label>Payment method<FormSelect aria-label={payments.length > 1 ? 'Payment method for payment ' + (index + 1) : 'Payment method'} className={workspaceField} value={payment.mode} onChange={event => { setAccountsOpen(true); setPayments(rows => rows.map(row => row.id === payment.id ? { ...row, mode: event.target.value as typeof row.mode, bankAccountId: '' } : row)) }}>{['cash', 'bank', 'upi', 'cheque'].map(mode => <option key={mode}>{mode}</option>)}</FormSelect></label>{payment.mode !== 'cash' && <label className="invoice-payment-bank">Bank account<FormSelect aria-label={payments.length > 1 ? 'Bank account for payment ' + (index + 1) : 'Bank account'} className={workspaceField} value={payment.bankAccountId} onChange={event => setPayments(rows => rows.map(row => row.id === payment.id ? { ...row, bankAccountId: event.target.value } : row))}><option value="">Select active account</option>{activeAccounts.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</FormSelect></label>}<Button type="button" onClick={() => setPayments(rows => rows.filter(row => row.id !== payment.id))}>{payments.length > 1 ? 'Remove payment ' + (index + 1) : 'Remove payment'}</Button></div>)}
      {accountsOpen && (accounts.isError || accounts.isPaused) && <p role="alert">Could not load bank accounts. <Button type="button" onClick={() => { void accounts.refetch() }}>Retry</Button></p>}
      <Button type="button" className={workspaceButton} disabled={!!actions?.onlineQuote || payments.length >= 10} onClick={() => setPayments(rows => [...rows, { id: crypto.randomUUID(), amount: '', mode: 'cash', bankAccountId: '' }])}>+ Add / Split Payment</Button>
      <p className="text-xs text-ink-muted">{actions?.onlineQuote ? 'Online conversion has no inline collection. Record actual receipt through Payment In after the invoice is saved.' : 'Leave payments empty for unpaid invoices. Payments must be positive and cannot exceed the invoice total.'}</p>
      <div aria-live="polite">{current ? <>
        <VoucherAmountSummary rows={[
          ['Taxable Amount', current.invoice.totals.taxablePaise], ['Round Off', current.invoice.totals.roundOffPaise], ['Amount Received', receivedPaise],
        ]} totalPaise={current.invoice.totals.totalPaise} balancePaise={sumPaise([current.invoice.totals.totalPaise, -receivedPaise])} />
        {current.issues.map((issue, index) => <p key={index} role="alert">{issue.message}</p>)}
        {current.warnings.map((warning, index) => <p key={index}>{warning}</p>)}
      </> : <p>Preview to calculate final taxes, pricing and stock checks.</p>}</div>
    </div>
  </fieldset>
  return { reviewed:reviewedKey===key, setReviewed:(value:boolean)=>setReviewedKey(value?key:''), footer, save, showPreview, current, error, attempted, busy, uncertain, accepted, serial, setSerial,
    register: () => action.run(async () => { try { await actions?.registerDevice(); setError(''); return true } catch (failure) { setError(failure instanceof Error ? failure.message : 'Device registration failed.'); return false } }, registrationIntent),
    dirty: !accepted && (!!basic.partyId || basic.lines.length > 0 || !!note || charges.length > 0 || payments.length > 0),
  }
}
