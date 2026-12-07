import { X } from 'lucide-react';
import { salesReturnRefundPreviewSchema, type SalesVoucherPaymentMode } from '@pos/contracts';
import { formatINR, formatScaledInteger, parseExactScaledDecimal, sumPaise } from '@pos/domain';
import { FormInput } from '../../components/FormControls.tsx';
import { IconButton } from '../../components/Button.tsx';
import { SearchSelect } from '../../components/SearchSelect.tsx';
import { QuoteField } from '../quotations/QuotationEditorFields.tsx';
import { quotationDateLabel } from '../quotations/quotationViewModel.ts';
import { VoucherPaymentMode } from './VoucherPaymentFields.tsx';
import type { DemoSalesInvoice } from './salesVoucherPreview.ts';

export type SalesReturnRefundFields = { amount: string; mode: SalesVoucherPaymentMode; full: boolean };

export function readSalesReturnRefund(fields: SalesReturnRefundFields, total: number, linked: boolean) {
  const amount = linked ? 0 : fields.full ? total : parseExactScaledDecimal(fields.amount.trim() || '0', 2);
  const parsed = salesReturnRefundPreviewSchema.safeParse({ amount, mode: fields.mode });
  if (!parsed.success) return { error: 'Enter a non-negative refund amount with up to two decimal places.' };
  if (parsed.data.amount > total) return { error: 'Refund cannot exceed the Sales Return total.' };
  return { value: parsed.data };
}

export function SalesReturnLink({ invoices, partyId, value, onChange, error }: {
  invoices: readonly DemoSalesInvoice[]; partyId?: string | undefined; value: string;
  onChange: (id: string) => void; error?: string | undefined;
}) {
  return <div className="grid gap-1">
    {partyId ? <div className="flex items-center gap-2 [&>div]:flex-1">
      <SearchSelect label="Link to Invoice" placeholder="Search invoices" value={value} invalid={Boolean(error)}
        clearOnSearch={false} onChange={onChange} stackedLabel options={invoices.filter(invoice => invoice.partyId === partyId && (invoice.id === value || invoice.lines.length > 0)).map(invoice => ({
          id: invoice.id, label: 'Invoice #' + invoice.number, searchText: invoice.number + ' ' + quotationDateLabel(invoice.date),
          content: <span className="flex w-full flex-wrap justify-between gap-2"><span>#{invoice.number} · {quotationDateLabel(invoice.date)}</span><span>{formatINR(invoice.total)}</span></span>,
        }))} />
      {value && <IconButton type="button" variant="neutral" className="self-end" title="Unlink invoice" aria-label="Unlink invoice" onClick={() => onChange('')}><X size={15} /></IconButton>}
    </div> : <QuoteField label="Link to Invoice" disabled placeholder="Search invoices" />}
    {!partyId && <small className="text-ink-muted">Choose a party to search their invoices.</small>}
    {error && <p className="quote-error" role="alert">{error}</p>}
  </div>;
}

export function SalesReturnRefund({ draft, total, error, linked, onChange }: {
  draft: SalesReturnRefundFields; total: number; error?: string | undefined; linked: boolean;
  onChange: (value: SalesReturnRefundFields) => void;
}) {
  const { value } = readSalesReturnRefund(draft, total, linked);
  return <div className="grid gap-2 border-t border-border pt-2">
    <h3 className="font-semibold">Refund</h3>
    {linked && <p className="text-xs text-ink-muted">This linked return is applied as a credit to the source invoice in the demo.</p>}
    <div className="payment-in-amounts">
      <QuoteField label="Refund Amount (₹)" inputMode="decimal" maxLength={16} disabled={linked || draft.full}
        value={linked ? '0' : draft.full ? formatScaledInteger(total, 2) : draft.amount} error={error}
        onChange={event => onChange({ ...draft, amount: event.target.value })} />
      <VoucherPaymentMode label="Refund Mode" value={draft.mode} disabled={linked || !value?.amount}
        onChange={mode => onChange({ ...draft, mode })} />
    </div>
    <label className="quote-checkbox"><FormInput type="checkbox" checked={draft.full} disabled={linked || total === 0}
      onChange={event => onChange({ ...draft, full: event.target.checked })} />Mark as fully refunded</label>
    <p className="flex justify-between gap-2"><span>Balance Amount</span><strong>{formatINR(sumPaise([total, -(value?.amount ?? 0)]))}</strong></p>
  </div>;
}

