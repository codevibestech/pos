import { useState } from 'react'
import { ArrowLeft, Keyboard, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { TransactionsResponse } from '@pos/contracts'
import { formatINR, formatQty } from '@pos/domain'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import { sampleInvoices, statusLabels } from './SalesInvoices.tsx'
import { SALES_INVOICES_PATH } from './routes.ts'
import '../parties.css'

const control = 'inline-flex min-h-9 items-center gap-2 rounded border border-border px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50'
const dateLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' })

export function SalesInvoiceDetailView({ invoiceId, businessName, data, loading, failed, onRetry }: {
  invoiceId: string; businessName: string; data: TransactionsResponse['transactions'][number] | undefined
  loading: boolean; failed: boolean; onRetry: () => void
}) {
  const [paymentsOpen, setPaymentsOpen] = useState(true)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const sample = sampleInvoices.find(row => 'sample-' + row.number === invoiceId)
  const invoice = data?.transaction
  const number = invoice?.number ?? sample?.number
  const status = data?.status ?? sample?.status
  const amount = invoice?.totals.totalPaise ?? sample?.totalPaise ?? 0
  const received = data?.settledPaise ?? sample?.settledPaise ?? 0
  const balance = data?.remainingPaise ?? (sample?.status === 'cancelled' ? 0 : amount - received)
  const initial = invoice?.payments.reduce((sum, payment) => sum + payment.amountPaise, 0) ?? received
  const tax = invoice ? invoice.totals.cgstPaise + invoice.totals.sgstPaise + invoice.totals.igstPaise + invoice.totals.cessPaise : 0

  return <section className="workspace-list-panel gap-3 p-4" aria-labelledby="sales-invoice-detail-title">
    <header className="flex shrink-0 flex-wrap items-center gap-3">
      <Link to={SALES_INVOICES_PATH} className={control} aria-label="Back to Sales Invoices"><ArrowLeft size={17} /></Link>
      <h1 id="sales-invoice-detail-title" className="text-lg font-semibold text-ink">Sales Invoice{number && ' #' + number}</h1>
      {status && <span className={'rounded px-2 py-1 text-xs font-medium ' + (status === 'unpaid' ? 'bg-red-50 text-red-700' : status === 'partial' ? 'bg-amber-50 text-amber-800' : status === 'paid' ? 'bg-green-50 text-green-800' : 'bg-bg')}>{statusLabels[status]}</span>}
      {sample && <span className="text-ink-muted">Sample invoice</span>}
      <button type="button" aria-label="Keyboard shortcuts" aria-expanded={shortcutsOpen} className={control + ' ml-auto cursor-pointer'} onClick={() => setShortcutsOpen(true)}><Keyboard size={17} /></button>
    </header>
    {!invoice && !sample ? <div className="rounded border border-border p-4" role="status">
      {loading ? 'Loading invoice…' : failed ? <>Could not load this invoice. <button type="button" className="cursor-pointer underline" onClick={onRetry}>Retry</button></> : 'Sales invoice not found.'}
    </div> : <>
      <div className="flex shrink-0 flex-wrap gap-2 border-b border-border pb-3">
        {['Download PDF', 'Print Thermal', 'Share', 'Generate E-way Bill', 'Generate e-Invoice', 'Record Payment In'].map(label =>
          <button type="button" key={label} className={control} disabled>{label}</button>)}
        {!paymentsOpen && <button type="button" className={control + ' cursor-pointer'} onClick={() => setPaymentsOpen(true)}>Payment History</button>}
      </div>
      <div className={'grid min-h-0 flex-1 gap-3 overflow-auto ' + (paymentsOpen ? 'lg:grid-cols-[minmax(0,5fr)_minmax(15rem,2fr)]' : '')}>
        <div className="min-h-0 overflow-auto rounded bg-surface-sunken p-3 md:p-5" tabIndex={0} aria-label="Invoice preview">
          <article className="mx-auto max-w-4xl rounded border border-border bg-white p-4 text-sm text-ink md:p-7">
            <p className="mb-3 text-xs font-semibold">SALES INVOICE <span className="ml-2 font-normal text-ink-muted">ORIGINAL FOR RECIPIENT</span></p>
            <div className="grid grid-cols-2 border border-border">
              <strong className="border-r border-border p-3">{sample ? 'Sample Business' : businessName}</strong>
              <div className="grid grid-cols-2 gap-2 p-3"><span>Invoice No.<strong className="block">{number}</strong></span>
                <span>Invoice Date<strong className="block">{invoice ? dateLabel.format(new Date(invoice.date)) : '—'}</strong></span></div>
              <div className="col-span-2 border-t border-border p-3">
                <div className="text-xs text-ink-muted">BILL TO</div><strong>{invoice?.partyNameSnapshot ?? sample?.party}</strong>
                {invoice?.partyAddressSnapshot && <p className="whitespace-pre-line">{invoice.partyAddressSnapshot}</p>}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[510px] border-collapse text-left [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2">
                <thead className="bg-amber-50"><tr>{['No.', 'Items', 'HSN', 'Quantity', 'Price/Item', 'Discount', 'Total'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
                <tbody>{invoice ? invoice.lines.map((line, index) => <tr key={line.id}>
                  <td>{index + 1}</td><td>{line.nameSnapshot}</td><td>{line.hsnSnapshot ?? '—'}</td><td>{formatQty(line.qtyMilli)} {line.unitSnapshot}</td>
                  <td>{formatINR(line.ratePaise)}</td><td>{formatINR(line.discountPaise)}</td><td>{formatINR(line.totalPaise)}</td>
                </tr>) : <tr><td>1</td><td>Sample Item</td><td>—</td><td>1 PCS</td><td>{formatINR(amount)}</td><td>₹0</td><td>{formatINR(amount)}</td></tr>}</tbody>
                <tfoot className="bg-amber-50"><tr><th colSpan={6}>Total</th><td>{formatINR(amount)}</td></tr></tfoot>
              </table>
            </div>
            <dl className="mt-3 grid grid-cols-2 gap-2 border border-border p-3">
              <dt>Taxable Value</dt><dd className="text-right">{formatINR(invoice?.totals.taxablePaise ?? amount)}</dd>
              <dt>Total Tax Amount</dt><dd className="text-right">{formatINR(tax)}</dd>
              <dt className="font-semibold">Invoice Amount</dt><dd className="text-right font-semibold">{formatINR(amount)}</dd>
            </dl>
            {invoice?.note && <p className="mt-3 whitespace-pre-line">{invoice.note}</p>}
          </article>
        </div>
        {paymentsOpen && <aside className="flex min-h-52 flex-col rounded-xl border border-border bg-white">
          <div className="border-b border-border p-4">
            <header className="mb-3 flex items-center justify-between gap-2"><h2 className="text-base font-semibold">Payment History</h2>
              <button type="button" className="cursor-pointer text-ink-muted" aria-label="Close Payment History" onClick={() => setPaymentsOpen(false)}><X size={17} /></button></header>
            <dl className="grid grid-cols-2 gap-2"><dt>Invoice Amount</dt><dd className="text-right">{formatINR(amount)}</dd>
              <dt>Initial Amount Received</dt><dd className="text-right">{formatINR(initial)}</dd></dl>
          </div>
          <dl className="mt-auto grid grid-cols-2 gap-2 border-t border-border p-4">
            <dt>Total Amount Received</dt><dd className="text-right">{formatINR(received)}</dd>
            <dt className="font-semibold">Balance Amount</dt><dd className={'text-right font-semibold ' + (balance > 0 ? 'text-danger' : '')}>{formatINR(balance)}</dd>
          </dl>
        </aside>}
      </div>
    </>}
    <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen(open => !open)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
