import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Keyboard, X } from 'lucide-react'
import type { PostedTransaction, PostedTransactionLine, TransactionsResponse } from '@pos/contracts'
import { formatINR, sumPaise } from '@pos/domain'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { SkeletonBlock, SkeletonLayout } from '../../components/AsyncState.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import { statusLabels } from './SalesInvoices.tsx'
import { SALES_INVOICES_PATH } from './routes.ts'
import '../parties.css'
import { workspaceButton } from '../workspaceControls.ts'
import { InvoiceActionMenu } from './InvoiceActionMenu.tsx'
import { InvoiceLifecycleDialog, type CancelInvoice } from './InvoiceLifecycleDialog.tsx'
import { InvoiceDocument } from './InvoiceDocument.tsx'
import { VoucherDocumentActions } from './VoucherDocumentActions.tsx'
import '../quotations/quotations.css'
import { RecordInvoicePayment, type InvoicePaymentActions } from './RecordInvoicePayment.tsx'

const control = workspaceButton
const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' })

export type SalesInvoiceDetailData = Pick<TransactionsResponse['transactions'][number], 'status' | 'settledPaise' | 'remainingPaise'> & {
  transaction: Pick<PostedTransaction, 'number' | 'date' | 'dueDate' | 'partyNameSnapshot' | 'partyAddressSnapshot' |
    'payments' | 'pricing' | 'totals' | 'shippingAddressSnapshot' | 'note' | 'createdAt'> & {
    lines: readonly Pick<PostedTransactionLine, 'id' | 'nameSnapshot' | 'batchSnapshots' | 'serialNumbersSnapshot' |
      'hsnSnapshot' | 'qtyMilli' | 'unitSnapshot' | 'ratePaise' | 'discountPaise' | 'totalPaise'>[]
  }
}
export type InvoicePaymentHistoryEntry = {
  id: string
  number: string
  date: string
  mode: string
  amountPaise: number
  discountPaise: number
  href: string
}

export function SalesInvoiceDetailView({ actions, outputActions, syncNote, documentLabel="Sales Invoice", businessName, data, loading, failed, onRetry, audit = false, paymentActions, paymentHistory,
  backTo = { to: SALES_INVOICES_PATH, label: 'Back to Sales Invoices' }, preview = false, purchase = false, invoiceId, onCancelInvoice }: {
  purchase?: boolean; onCancelInvoice?: CancelInvoice | undefined
  documentLabel?:string; actions?:ReactNode; outputActions?:ReactNode; syncNote?:string|undefined;
  paymentActions?: InvoicePaymentActions | undefined
  paymentHistory?: readonly InvoicePaymentHistoryEntry[]
  backTo?: { to: string; label: string }
  preview?: boolean
  audit?: boolean
  invoiceId: string; businessName: string; data: SalesInvoiceDetailData | undefined
  loading: boolean; failed: boolean; onRetry: () => void
}) {
  const [paymentsOpen, setPaymentsOpen] = useState(!purchase)
  const [lifecycle, setLifecycle] = useState<'cancel' | 'delete' | null>(null)
  const documentRef = useRef<HTMLElement>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [paymentOpen, setPaymentOpen] = useState(false)
  const invoice = data?.transaction
  const number = invoice?.number
  const status = data?.status
  const amount = invoice?.totals.totalPaise ?? 0
  const received = data?.settledPaise ?? 0
  const balance = data?.remainingPaise ?? sumPaise([amount, -received])
  const canRecord = !audit && (!invoice || !!paymentActions) && (!!paymentActions?.initialAttempt || ((status === 'unpaid' || status === 'partial') && balance > 0))
  const initial = invoice ? sumPaise(invoice.payments.map(payment => payment.amountPaise)) : received
  const historyReceived = paymentHistory && sumPaise([initial, ...paymentHistory.map(entry => entry.amountPaise)])
  const purchaseDocument = purchase && invoice && number ? <InvoiceDocument
    businessName={businessName} documentLabel={documentLabel} invoice={invoice} purchase /> : null

  return <section className="workspace-list-panel gap-3 p-4" aria-labelledby="sales-invoice-detail-title">
    <WorkspaceHeader
      className="flex shrink-0 flex-wrap items-center gap-3"
      titleId="sales-invoice-detail-title"
      title={audit && !purchase ? 'Voucher' : documentLabel + (number ? ' #' + number : '')}
      titleClassName="text-lg font-semibold text-ink"
      leading={<WorkspaceBackButton className={control} label={backTo.label} iconSize={17} to={backTo.to} />}
      badge={preview && <span className="rounded bg-bg px-2 py-1 text-xs text-ink-muted">Demo invoice</span>}
      actions={<>{actions}
        {purchase && !audit && number && <InvoiceActionMenu id={invoiceId} number={number} purchase cancelled={status === 'cancelled'} allowReturn={!!onCancelInvoice} onLifecycle={setLifecycle} />}
        {status && <span className={'rounded px-2 py-1 text-xs font-medium ' + (status === 'unpaid' ? 'bg-red-50 text-red-700' : status === 'partial' ? 'bg-amber-50 text-amber-800' : status === 'paid' ? 'bg-green-50 text-green-800' : 'bg-bg')}>{statusLabels[status]}</span>}
        <IconButton type="button" aria-label="Keyboard shortcuts" aria-expanded={shortcutsOpen} className={control + ' ml-auto cursor-pointer'} onClick={() => setShortcutsOpen(true)}><Keyboard size={17} /></IconButton>
      </>}
    />
    {syncNote&&<p role="status" className="text-sm text-ink-muted">{syncNote}</p>}
    {!invoice ? <div className="min-h-0 flex-1 overflow-auto rounded border border-border bg-surface-sunken p-4" role={loading ? undefined : 'status'}>
      {loading ? <SkeletonLayout as="article" label="Loading invoice preview" className="mx-auto grid max-w-4xl gap-3 rounded border border-border bg-white p-6" pulse>
        <SkeletonBlock solid className="h-5 w-1/2" />
        <SkeletonBlock solid className="h-4 w-3/4" />
        <div className="my-3 border-t border-border" aria-hidden="true" />
        {Array.from({ length: 5 }, (_, index) => <SkeletonBlock key={index} solid className="h-4" />)}
        <SkeletonBlock solid className="ml-auto mt-3 h-4 w-1/3" />
      </SkeletonLayout> : failed ? <>Could not load this invoice. <Button type="button" className="cursor-pointer underline" onClick={onRetry}>Retry</Button></> : documentLabel + ' not found.'}
    </div> : <>
      {!audit && <div className="flex shrink-0 flex-wrap gap-2 border-b border-border pb-3">
        {purchaseDocument && number && <VoucherDocumentActions title={documentLabel + ' #' + number}
          filename={'purchase-invoice-' + number} preview={documentRef} printContent={purchaseDocument} thermal
          share={{ name: 'purchase invoice', copied: 'Purchase invoice details copied.', text: () =>
            [documentLabel + ' #' + number, invoice.partyNameSnapshot, formatINR(amount)].join('\n') }} />}
        {outputActions}
        {!purchase && (outputActions?['Share','Generate E-way Bill','Generate e-Invoice']:['Download PDF', 'Print Thermal', 'Share', 'Generate E-way Bill', 'Generate e-Invoice']).map(label =>
          <Button type="button" key={label} className={control} disabled>{label}</Button>)}
        {!paymentsOpen && <Button type="button" className={control + ' cursor-pointer'} onClick={() => setPaymentsOpen(true)}>Payment History</Button>}
        {canRecord && <Button type="button" disabled={purchase && loading} className={control + ' ml-auto cursor-pointer border-primary bg-primary font-semibold text-white hover:bg-primary-hover'} onClick={() => setPaymentOpen(true)}>{purchase ? 'Record Payment Out' : 'Record Payment In'}</Button>}
      </div>}
      <div className={'grid min-h-0 flex-1 gap-3 overflow-auto ' + ((audit || paymentsOpen) ? 'lg:grid-cols-[minmax(0,5fr)_minmax(15rem,2fr)]' : '')}>
        <div className="min-h-0 overflow-auto rounded bg-surface-sunken p-3 md:p-5" tabIndex={0} aria-label="Invoice preview">
          <InvoiceDocument documentRef={documentRef} businessName={businessName} documentLabel={documentLabel} invoice={invoice} purchase={purchase} />
        </div>
        {audit ? <aside className="rounded-lg border border-border bg-white">
          <h2 className="border-b border-border p-4 text-base font-semibold">Version History</h2>
          <div className="m-3 flex items-center gap-3 rounded border border-primary/30 bg-primary/5 p-3">
            <span className="rounded bg-primary/10 px-2 py-1 font-medium text-primary-deep">1.0</span>
            <div><strong className="block">Created</strong>{invoice && <time dateTime={invoice.createdAt}>{new Intl.DateTimeFormat('en-IN', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(invoice.createdAt))}</time>}</div>
          </div>
        </aside> : paymentsOpen && <aside className="flex min-h-52 flex-col rounded-xl border border-border bg-white">
          <div className="border-b border-border p-4">
            <header className="mb-3 flex items-center justify-between gap-2"><h2 className="text-base font-semibold">Payment History</h2>
              <IconButton type="button" className="cursor-pointer text-ink-muted" aria-label="Close Payment History" onClick={() => setPaymentsOpen(false)}><X size={17} /></IconButton></header>
            <dl className="grid grid-cols-2 gap-2"><dt>Invoice Amount</dt><dd className="text-right">{formatINR(amount)}</dd>
              <dt>Initial Amount {purchase ? 'Paid' : 'Received'}</dt><dd className="text-right">{formatINR(initial)}</dd></dl>
          </div>
          {paymentHistory && <ul className="min-h-0 overflow-y-auto divide-y divide-border">
            {paymentHistory.map(entry => <li key={entry.id} className="grid grid-cols-2 gap-2 p-4 text-sm">
              <Link to={entry.href} className="font-semibold text-primary-deep hover:underline">Payment {purchase ? 'Out' : 'In'} #{entry.number}</Link>
              <span className="text-right">{formatINR(entry.amountPaise)}</span>
              <time className="text-ink-muted" dateTime={entry.date}>{dateLabel.format(new Date(entry.date))}</time>
              <span className="text-right text-ink-muted">{entry.mode}</span>
              {entry.discountPaise > 0 && <><span className="text-ink-muted">Discount</span><span className="text-right">{formatINR(entry.discountPaise)}</span></>}
            </li>)}
            {!paymentHistory.length && <li className="p-4 text-sm text-ink-muted">No payments allocated to this invoice.</li>}
          </ul>}
          <dl className="mt-auto grid grid-cols-2 gap-2 border-t border-border p-4">
            <dt>{historyReceived === undefined ? 'Total Settled (payments + returns)' : purchase ? 'Total Amount Paid' : 'Total Amount Received'}</dt>
            <dd className="text-right">{formatINR(historyReceived ?? received)}</dd>
            <dt className="font-semibold">Balance Amount</dt><dd className={'text-right font-semibold ' + (balance > 0 ? 'text-danger' : '')}>{formatINR(balance)}</dd>
          </dl>
        </aside>}
      </div>
    </>}
    {paymentOpen && canRecord && number && <RecordInvoicePayment purchase={purchase} actions={paymentActions} number={number} amount={amount} pending={balance} dueDate={invoice?.dueDate} onClose={() => setPaymentOpen(false)} />}
    {lifecycle && <InvoiceLifecycleDialog mode={lifecycle} id={invoiceId} canCancel={status !== 'cancelled' && !!onCancelInvoice}
      documentName="purchase invoice" onCancelInvoice={onCancelInvoice} onClose={() => setLifecycle(null)} onChooseCancel={() => setLifecycle('cancel')} />}
    <KeyboardShortcuts enabled={!paymentOpen && !lifecycle} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen(open => !open)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
