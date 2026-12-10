import { Button } from "../../components/Button.tsx";
import { definitiveWriteRejection } from '@pos/api-client'
import { useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { uuidv7 } from 'uuidv7'
import { createTransactionPaymentSchema, type BankAccount, type CreateTransactionPaymentInput } from '@pos/contracts'
import { formatINR, formatScaledInteger, parseExactScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { toast } from '../../store/toastStore.ts'
import './invoice-item-picker.css'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'

const field = workspaceField + ' py-2'
const label = 'grid gap-1 text-ink-muted'
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' })

export type InvoicePaymentActions = { automaticNumbering?:boolean; issue?:(input:Omit<CreateTransactionPaymentInput,'number'>)=>Promise<void>; scope: string; partyId: string; invoiceId: string; initialAttempt?: CreateTransactionPaymentInput | undefined; loadAccounts: () => Promise<BankAccount[]>; save: (input: CreateTransactionPaymentInput) => Promise<void> }
export function RecordInvoicePayment({ number, amount, pending, dueDate, onClose, actions, purchase = false }: {
  purchase?: boolean
  actions?: InvoicePaymentActions | undefined
  number: string; amount: number; pending: number; dueDate: string | null | undefined; onClose: () => void
}) {
  const amountLabel = purchase ? 'Amount Paid' : 'Amount Received'
  const discountLabel = purchase ? 'Payment Out Discount' : 'Payment In Discount'
  const [received, setReceived] = useState(() => formatScaledInteger(pending, 2))
  const receivedPaise = parseExactScaledDecimal(received, 2)
  const valid = receivedPaise !== null && receivedPaise > 0 && receivedPaise <= pending
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const [date, setDate] = useState(today)
  const [mode, setMode] = useState<'cash' | 'bank' | 'upi' | 'cheque'>('cash')
  const [bankAccountId, setBankAccountId] = useState('')
  const [note, setNote] = useState('')
  const [identity] = useState(() => ({ id: uuidv7(), mutationId: uuidv7() }))
  const [paymentNumber, setPaymentNumber] = useState(() => (purchase ? 'PAYOUT/' : 'PAYIN/') + today.replaceAll('-', '') + '/' + identity.id.slice(-8))
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(!!actions?.initialAttempt)
  const submitted = useRef<CreateTransactionPaymentInput | null>(actions?.initialAttempt ?? null)
  const action = useUIAction()
  const revision = useMemo(() => ({}), [received, date, mode, bankAccountId, note, paymentNumber])
  const accounts = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-bank-accounts', actions?.scope], enabled: !!actions && mode !== 'cash', queryFn: () => actions!.loadAccounts() })
  const save = () => action.run(async () => {
    setError('')
    if (!actions) return false
    if (!submitted.current) {
      if (!valid || date > today) { setError('Enter a positive amount within the invoice balance and a date no later than today.'); return false }
      const parsed = createTransactionPaymentSchema.safeParse({ ...identity, kind: purchase ? 'payment-out' : 'payment-in', partyId: actions.partyId, number: actions.automaticNumbering?'LOCAL':paymentNumber,
        date, note, payments: [{ mode, amountPaise: receivedPaise, bankAccountId: mode === 'cash' ? null : bankAccountId }], allocations: [{ transactionId: actions.invoiceId, amountPaise: receivedPaise }] })
      if (!parsed.success) { setError(parsed.error.issues.map(issue => issue.path.join('.') + ': ' + issue.message).join('\n')); return false }
      submitted.current = parsed.data
    }
    try { if(actions.automaticNumbering){const {number:_number,...input}=submitted.current;await actions.issue!(input);}else await actions.save(submitted.current); toast.success('Payment recorded.'); onClose(); return true }
    catch (failure) {
      const definite = definitiveWriteRejection(failure)
      if (definite && !uncertain) { submitted.current = null; setUncertain(false) } else setUncertain(true)
      setError(failure instanceof Error ? failure.message : 'Could not save payment.'); return false
    }
  }, revision)
  const close = useUnsavedClose({ dirty: !!actions, onClose, onSave: save, savingDisabled: action.pending })
  return <UnsavedDraftScope dirty={!!actions} onSave={save} onDiscard={onClose} savingDisabled={action.pending}><Modal title={'Record Payment For Invoice #' + number} className="invoice-picker invoice-picker-wide" onClose={() => { if (!action.pending && !uncertain) close.requestClose() }}>
    {actions?.initialAttempt && <p className="p-3">Recover payment {actions.initialAttempt.number} for {formatINR(actions.initialAttempt.payments.reduce((sum, row) => sum + row.amountPaise, 0))} using its original save.</p>}
    {error && <p role="alert" className="whitespace-pre-line p-3 text-danger">{error}{uncertain && ' Retry the same save before closing; the payment may already be recorded.'}</p>}
    <fieldset disabled={action.pending || uncertain} className="grid md:grid-cols-[2fr_1fr]">
      <div className="grid gap-4 p-4 md:border-r md:border-border">
        <div className="grid gap-3 rounded-lg border border-border bg-surface-sunken p-3 sm:grid-cols-2">
          <label className={label}>{amountLabel}<FormInput className={field} inputMode="decimal" aria-invalid={!!error && !valid} value={received} onChange={event => setReceived(event.target.value)} /></label>
          <label className={label}>{discountLabel}<FormInput className={field} value="0" disabled title="Payment discounts are unavailable through the transaction API" /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Payment Date<FormInput className={field} type="date" max={today} value={date} onChange={event => setDate(event.target.value)} /></label>
          <label className={label}>Payment Mode<FormSelect className={field} value={mode} onChange={event => { setMode(event.target.value as typeof mode); setBankAccountId('') }}>{['cash', 'upi', 'bank', 'cheque'].map(mode => <option key={mode}>{mode}</option>)}</FormSelect></label>
          {!actions?.automaticNumbering && <label className={label}>Payment number<FormInput className={field} maxLength={40} value={paymentNumber} onChange={event => setPaymentNumber(event.target.value)} /></label>}
          {mode !== 'cash' && <label className={label}>Bank account<FormSelect className={field} value={bankAccountId} onChange={event => setBankAccountId(event.target.value)}><option value="">Select account</option>{accounts.data?.filter(account => !account.archivedAt).map(account => <option key={account.id} value={account.id}>{account.name}</option>)}</FormSelect></label>}
          {(accounts.isError || accounts.isPaused) && mode !== 'cash' && <p role="alert">Could not load accounts. <Button type="button" onClick={() => { void accounts.refetch() }}>Retry</Button></p>}
        </div>
        <label className={label}>Notes<FormTextarea className={field} rows={3} maxLength={4000} value={note} onChange={event => setNote(event.target.value)} /></label>
      </div>
      <aside className="grid content-start gap-3 p-4">
        <div className="rounded border border-border p-3">
          <strong>Invoice #{number}</strong>
          <div className="flex justify-between gap-2"><span>Invoice Amount</span><span>{formatINR(amount)}</span></div>
          <div className="text-ink-muted">Due Date {dueDate ? day.format(new Date(dueDate)) : '—'}</div>
        </div>
        <h3 className="font-semibold">Record Payment Calculation</h3>
        <dl className="grid grid-cols-[1fr_auto] gap-1 rounded border border-border p-3 [&>dd]:text-right">
          <dt className="text-danger">Invoice Pending Amt.</dt><dd className="text-danger">{formatINR(pending)}</dd>
          <dt>{amountLabel}</dt><dd>{valid ? formatINR(receivedPaise) : '—'}</dd>
          <dt>{discountLabel}</dt><dd>{formatINR(0)}</dd>
          <dt className="mt-2 border-t border-border pt-2 font-semibold">Balance Amount</dt>
          <dd className="mt-2 border-t border-border pt-2 font-semibold">{valid ? formatINR(pending - receivedPaise) : '—'}</dd>
        </dl>
      </aside>
    </fieldset>
    <footer className="invoice-picker-footer text-sm">
      <p className="mr-auto text-ink-muted">{actions ? 'Records bookkeeping only; no money is transferred.' : 'Payment saving is unavailable.'}</p>
      <Button type="button" className={workspaceButton + ' cursor-pointer hover:bg-bg'} disabled={action.pending || uncertain} onClick={close.requestClose}>Close</Button>
      <Button type="button" className={workspaceButton + ' border-transparent bg-primary font-semibold text-white'} disabled={!actions || action.pending} onClick={() => { void save() }}>{action.pending ? 'Saving…' : uncertain ? 'Retry same save' : 'Save'}</Button>
    </footer>
  </Modal>{close.confirmation}</UnsavedDraftScope>
}
