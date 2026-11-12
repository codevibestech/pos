import { useState } from 'react'
import { formatINR, formatScaledInteger, parseScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import './invoice-item-picker.css'

const field = workspaceField + ' py-2'
const label = 'grid gap-1 text-ink-muted'
const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' })

export function RecordInvoicePayment({ number, amount, pending, dueDate, onClose }: {
  number: string; amount: number; pending: number; dueDate: string | null | undefined; onClose: () => void
}) {
  const [received, setReceived] = useState(() => formatScaledInteger(pending, 2))
  const receivedPaise = parseScaledDecimal(received, 2)
  const valid = receivedPaise !== null && receivedPaise >= 0 && receivedPaise <= pending
  return <Modal title={'Record Payment For Invoice #' + number} className="invoice-picker invoice-picker-wide" onClose={onClose}>
    <div className="grid md:grid-cols-[2fr_1fr]">
      <div className="grid gap-4 p-4 md:border-r md:border-border">
        <div className="grid gap-3 rounded-lg border border-border bg-surface-sunken p-3 sm:grid-cols-2">
          <label className={label}>Amount Received<input className={field} inputMode="decimal" value={received} onChange={event => setReceived(event.target.value)} /></label>
          <label className={label}>Payment In Discount<input className={field} value="0" disabled /></label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label}>Payment Date<input className={field} type="date" defaultValue={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())} /></label>
          <label className={label}>Payment Mode<select className={field} defaultValue="Cash">{['Cash', 'UPI', 'Bank Transfer', 'Cheque'].map(mode => <option key={mode}>{mode}</option>)}</select></label>
        </div>
        <label className={label}>Notes<textarea className={field} rows={3} /></label>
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
          <dt>Amount Received</dt><dd>{valid ? formatINR(receivedPaise) : '—'}</dd>
          <dt>Payment In Discount</dt><dd>{formatINR(0)}</dd>
          <dt className="mt-2 border-t border-border pt-2 font-semibold">Balance Amount</dt>
          <dd className="mt-2 border-t border-border pt-2 font-semibold">{valid ? formatINR(pending - receivedPaise) : '—'}</dd>
        </dl>
      </aside>
    </div>
    <footer className="invoice-picker-footer text-sm">
      <p className="mr-auto text-ink-muted">Payment saving is unavailable.</p>
      <button type="button" className={workspaceButton + ' cursor-pointer hover:bg-bg'} onClick={onClose}>Close</button>
      <button type="button" className={workspaceButton + ' border-transparent bg-primary font-semibold text-white'} disabled>Save</button>
    </footer>
  </Modal>
}
