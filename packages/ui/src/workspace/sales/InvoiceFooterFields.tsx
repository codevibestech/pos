import { IconButton, Button } from "../../components/Button.tsx";
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, CircleX, FilePenLine, Landmark, QrCode } from 'lucide-react'
import { ITEM_GST_RATE_PRESETS_BP, type BankAccount, type PostedTransaction, type StoreQuote } from '@pos/contracts'
import { formatINR, parseScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { ContentSkeleton } from '../../components/AsyncState.tsx'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import './invoice-item-picker.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

const field = workspaceField
const action = 'cursor-pointer text-left font-semibold text-primary-deep'
const remove = 'cursor-pointer text-ink-muted hover:text-danger'
type AccountKind = 'bank' | 'qr'
const paymentMethods = ['Cash', 'UPI', 'Card', 'Netbanking', 'Bank Transfer', 'Cheque'] as const
type PaymentMethod = typeof paymentMethods[number]

function AmountField({ label, suffix, prefix = '₹' }: { label: string; suffix?: string; prefix?: string }) {
  return <label className="flex min-w-0 rounded border border-border bg-white">
    {prefix && <span className="grid place-items-center bg-bg px-2">{prefix}</span>}
    <FormInput className="min-h-9 min-w-0 flex-1 px-2" aria-label={label} inputMode="decimal" placeholder="0" />
    {suffix && <span className="grid place-items-center bg-bg px-2">{suffix}</span>}
  </label>
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return <IconButton type="button" className={remove} aria-label={label} onClick={onClick}><CircleX size={16} /></IconButton>
}

export function InvoiceFooterFields({ scope, loadBankAccounts, posted, creditTotals, previewQuote, creditNoteInput }: {
  creditNoteInput?: { note: string; onNote: (value: string) => void } | undefined
  scope: string; loadBankAccounts: () => Promise<BankAccount[]>; posted?: PostedTransaction | undefined
  creditTotals?: Pick<PostedTransaction['totals'], 'taxablePaise' | 'totalPaise'> | undefined
  previewQuote?: StoreQuote | undefined
}) {
  const [localNotes, setLocalNotes] = useState<string | null>(posted?.note || null)
  const notes = creditNoteInput ? (localNotes === null && !creditNoteInput.note ? null : creditNoteInput.note) : localNotes
  const setNotes = (value: string | null) => { setLocalNotes(value); creditNoteInput?.onNote(value ?? '') }
  const [terms, setTerms] = useState<string | null>(null)
  const [charges, setCharges] = useState<string[]>([])
  const [discount, setDiscount] = useState(false)
  const [roundOff, setRoundOff] = useState(false)
  const [payments, setPayments] = useState<{ id: string; amount: string; method: PaymentMethod }[]>([{ id: 'initial', amount: '', method: 'Cash' }])
  const [picker, setPicker] = useState<AccountKind | null>(null)
  const [selections, setSelections] = useState<Partial<Record<AccountKind, BankAccount>>>({})
  const accounts = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-bank-accounts', scope], enabled: !!picker, queryFn: loadBankAccounts, retry: false })
  const received = payments.reduce((sum, payment) => sum + (parseScaledDecimal(payment.amount, 2) ?? 0), 0)
  const addCharge = () => setCharges(rows => [...rows, crypto.randomUUID()])
  const textRow = (label: string, placeholder: string, value: string | null, update: (next: string | null) => void) => value === null
    ? <Button type="button" className={action + ' flex min-h-12 w-full items-center gap-2 border-b border-border px-3'} onClick={() => update('')}><FilePenLine size={17} />Add {label}</Button>
    : <div className="grid gap-3 border-b border-border p-3">
      <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">{label}<Remove label={'Remove ' + label} onClick={() => update(null)} /></div>
      <FormInput className={field} aria-label={label} placeholder={placeholder} value={value} onChange={event => update(event.target.value)} />
    </div>
  const accountRow = (kind: AccountKind, label: string, icon: ReactNode) => <div className="flex min-h-12 items-center justify-between border-b border-border px-3">
    <Button type="button" className={action + ' flex items-center gap-2 py-2'} onClick={() => setPicker(kind)}>{icon}{selections[kind]?.name ?? label}</Button>
    {selections[kind] && <Remove label={'Remove ' + label.slice(4)} onClick={() => setSelections(current => {
      const next = { ...current }
      delete next[kind]
      return next
    })} />}
  </div>

  return <div className="grid md:grid-cols-[3fr_2fr]">
    <div className="md:border-r md:border-border">
      {textRow('Notes', 'Enter your notes', notes, setNotes)}
      {creditNoteInput ? <Button type="button" disabled title="Custom terms cannot be saved on this credit note" className={action + ' flex min-h-12 w-full items-center gap-2 border-b border-border px-3 opacity-45'}>Add Terms &amp; Conditions</Button> : textRow('Terms & Conditions', 'Enter your terms and conditions', terms, setTerms)}
      {!creditTotals && accountRow('bank', 'Add Bank Account', <Landmark size={17} />)}
      {!creditTotals && accountRow('qr', 'Add Payment QR', <QrCode size={17} />)}
    </div>
    {previewQuote ? <div className="grid content-start gap-3 p-3 text-sm"><div className="flex justify-between"><span>Delivery Charges</span><span>{formatINR(previewQuote.deliveryPaise)}</span></div><div className="flex justify-between"><strong>Taxable Amount</strong><span>{formatINR(previewQuote.taxablePaise)}</span></div><div className="flex justify-between"><span>GST / cess</span><span>{formatINR(previewQuote.taxPaise)}</span></div><div className="flex justify-between border-t border-border pt-3 text-lg font-semibold"><span>Total Amount</span><span>{formatINR(previewQuote.totalPaise)}</span></div></div> : creditTotals ? <div className="grid content-start gap-3 p-3 text-sm">
      <div className="flex justify-between"><strong>{creditNoteInput ? 'Original taxable amount' : 'Taxable Amount'}</strong><span>{formatINR(creditTotals.taxablePaise)}</span></div>
      <div className="flex justify-between border-t border-border pt-3 text-lg font-semibold"><span>{creditNoteInput ? 'Original invoice amount' : 'Total Amount'}</span><span>{formatINR(creditTotals.totalPaise)}</span></div>
    </div> : <div className="divide-y divide-border text-sm">
      <div className="grid gap-3 p-3">
        {charges.map((id, index) => <div key={id} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.3fr)_auto] items-center gap-2">
          <FormInput className={field} aria-label={'Charge name ' + (index + 1)} placeholder="Enter charge" />
          <AmountField label={'Charge amount ' + (index + 1)} />
          <FormSelect className={field} aria-label={'Charge tax ' + (index + 1)} defaultValue=""><option value="">No Tax Applicable</option>
            {ITEM_GST_RATE_PRESETS_BP.filter(rate => rate > 0).map(rate => <option key={rate} value={rate}>GST {rate / 100}%</option>)}
          </FormSelect>
          <Remove label={'Remove charge ' + (index + 1)} onClick={() => setCharges(rows => rows.filter(row => row !== id))} />
        </div>)}
        <Button type="button" className={action} onClick={addCharge}>{charges.length ? '+ Add Another Charge' : '+ Add Additional Charges'}</Button>
        <div className="flex justify-between"><strong>Taxable Amount</strong><span>{formatINR(posted?.totals.taxablePaise ?? 0)}</span></div>
        {discount ? <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
          <FormSelect className={field} aria-label="Discount timing"><option>After Tax</option><option>Before Tax</option></FormSelect>
          <AmountField label="Discount percentage" prefix="" suffix="%" />
          <AmountField label="Discount amount" />
          <Remove label="Remove discount" onClick={() => setDiscount(false)} />
        </div> : <Button type="button" className={action} onClick={() => setDiscount(true)}>+ Add Discount</Button>}
      </div>
      <div className="grid grid-cols-2 items-center gap-3 p-3">
        <label className="flex items-center gap-2"><FormInput type="checkbox" checked={roundOff} onChange={event => setRoundOff(event.target.checked)} /> Auto Round Off</label>
        <div className="flex min-w-0 rounded border border-border">
          <FormSelect className="bg-bg px-2" aria-label="Round off direction" disabled={roundOff}><option>+ Add</option><option>− Subtract</option></FormSelect>
          <FormInput className="min-h-9 min-w-0 flex-1 px-2" aria-label="Round off amount" inputMode="decimal" placeholder="0" disabled={roundOff} />
        </div>
        <strong className="text-lg">Total Amount</strong><FormInput className={field} aria-label="Total Amount" placeholder="Enter payment amount" value={posted ? formatINR(posted.totals.totalPaise) : ''} readOnly />
      </div>
      <div className="grid gap-3 p-3">
        <div className="flex justify-between"><span>Total Amount Received</span><span>{formatINR(received)}</span></div>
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
          {index > 0 && <Remove label={'Remove payment ' + (index + 1)} onClick={() => setPayments(rows => rows.filter(row => row.id !== id))} />}
        </div>)}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-ink-muted"><FormInput type="checkbox" disabled /> Mark as fully paid</label>
          <Button type="button" disabled={payments.length >= 10} className={action + ' disabled:opacity-50'} onClick={() => setPayments(rows => [...rows, { id: crypto.randomUUID(), amount: '', method: 'Cash' }])}>+ Split Payment</Button>
        </div>
      </div>
      <div className="flex justify-between p-3 font-semibold text-primary-deep"><span>Balance Amount</span><span>₹0</span></div>
      <div className="flex justify-end p-3"><Button type="button" disabled className="h-24 w-48 rounded border border-dashed border-current text-primary-deep opacity-60">+ Add Signature</Button></div>
    </div>}
    {picker && <AccountPicker kind={picker} accounts={accounts.data ?? []} loading={accounts.isPending && !accounts.isPaused}
      failed={accounts.isError || accounts.isPaused} retry={() => { void accounts.refetch() }} selectedId={selections[picker]?.id}
      onClose={() => setPicker(null)} onSave={account => { setSelections(current => ({ ...current, [picker]: account })); setPicker(null) }} />}
  </div>
}

function AccountPicker({ kind, accounts, loading, failed, retry, selectedId, onClose, onSave }: {
  kind: AccountKind; accounts: BankAccount[]; loading: boolean; failed: boolean; retry: () => void; selectedId: string | undefined
  onClose: () => void; onSave: (account: BankAccount) => void
}) {
  const title = kind === 'bank' ? 'Select Bank Account' : 'Select Payment QR Code'
  const eligible = accounts.filter(account => !account.archivedAt && (kind === 'bank' ? account.details : account.upiId))
  const [selection, setSelection] = useState(selectedId)
  const selected = eligible.find(account => account.id === selection) ?? eligible[0]
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key !== 'F7') return
      event.preventDefault()
      if (selected && !failed) onSave(selected)
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [selected, failed, onSave])
  return <Modal title={title} onClose={onClose} className="invoice-picker">
    <div className="max-h-72 overflow-y-auto text-sm">
      {loading ? <ContentSkeleton label="Loading accounts" cards={1} /> : failed ? <p className="p-4">Could not load accounts. <Button type="button" className={action} onClick={retry}>Retry</Button></p>
        : !eligible.length ? <p className="p-4">{kind === 'bank' ? 'No active accounts with bank details.' : 'No active accounts with a UPI ID.'}</p> : eligible.map(account => <label key={account.id} className={'flex cursor-pointer items-center gap-3 border-b border-border p-4 ' + (selected?.id === account.id ? 'bg-primary/5' : '')}>
          <Landmark size={20} className="text-ink-muted" />
          <span className="flex-1">{account.name}<small className="mt-1 block text-ink-muted">{kind === 'bank' ? `Acc: ${account.details?.accountNumber} · IFSC: ${account.details?.ifsc}` : `UPI ID: ${account.upiId}`}</small></span>
          <FormInput type="radio" name="invoice-account" checked={selected?.id === account.id} onChange={() => setSelection(account.id)} />
        </label>)}
    </div>
    <div className="border-y border-border bg-bg px-4 py-2 text-xs text-ink-muted">Keyboard shortcuts · Save <kbd>F7</kbd> · Move between focused accounts <kbd>↑</kbd> <kbd>↓</kbd></div>
    <footer className="invoice-picker-footer">
      <Button type="button" className={workspaceButton + ' cursor-pointer hover:bg-bg'} onClick={onClose}>Cancel [ESC]</Button>
      <Button type="button" className={workspaceButton + ' enabled:cursor-pointer border-transparent bg-primary font-semibold text-white enabled:hover:bg-primary-hover'} disabled={!selected || failed} onClick={() => { if (selected) onSave(selected) }}>Save [F7]</Button>
    </footer>
  </Modal>
}
