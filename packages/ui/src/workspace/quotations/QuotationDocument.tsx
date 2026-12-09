import { useRef, useState, type Ref } from 'react';
import { defaultVoucherQuickPreferences, VOUCHER_TRACKING_COLUMNS, type SalesReturnRefundPreview } from '@pos/contracts';
import { Keyboard } from 'lucide-react';
import { formatINR, formatQty, formatScaledInteger, sumPaise } from '@pos/domain';
import { Button, IconButton } from '../../components/Button.tsx';
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx';
import { VoucherVersionHistory } from '../../components/VoucherVersionHistory.tsx';
import { WorkspaceBackButton } from '../../components/WorkspaceBackButton.tsx';
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx';
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx';
import { VoucherAmountSummary } from '../sales/VoucherPricingFields.tsx';
import { VoucherDocumentActions } from '../sales/VoucherDocumentActions.tsx';
import { QuotationDemoNotice, QuotationMenu, QuotationStatus, quotationShortcuts, type QuotationActions } from './QuotationList.tsx';
import { currentQuotation, quotationDateLabel, type QuotationRecord, type QuotationSnapshot } from './quotationViewModel.ts';

export function QuotationTotals({ totals, showBalance = false }: { totals: QuotationSnapshot['totals'] | undefined; showBalance?: boolean }) {
  const rows = totals ? [
    ['Taxable Amount', totals.taxablePaise], ['CGST', totals.cgstPaise], ['SGST', totals.sgstPaise], ['IGST', totals.igstPaise],
    ['Cess', totals.cessPaise], ['Invoice Discount', totals.pricing?.invoiceDiscountPaise ? -totals.pricing.invoiceDiscountPaise : 0],
    ['Round Off', totals.roundOffPaise],
  ] as const : [];
  return <VoucherAmountSummary rows={rows.filter(([label, value]) => label === 'Taxable Amount' || value !== 0)}
    totalPaise={totals?.totalPaise} {...(showBalance && { balancePaise: totals?.totalPaise ?? null })} />;
}

export function QuotationDocument({ snapshot, sourceNumber, ref, salesReturn }: {
  snapshot: QuotationSnapshot; sourceNumber?: string | undefined; ref?: Ref<HTMLElement> | undefined;
  salesReturn?: {
    invoiceNumber?: string | undefined; refund: SalesReturnRefundPreview; businessName: string;
    paper?: 'standard' | 'compact';
  } | undefined;
}) {
  const { draft, totals } = snapshot;
  const invoice = sourceNumber !== undefined;
  const label = salesReturn ? 'Sales Return' : invoice ? 'Sales Invoice' : 'Quotation / Estimate';
  const fieldLabel = salesReturn ? 'Return' : invoice ? 'Invoice' : 'Quotation';
  const columns = draft.trackingColumns ?? defaultVoucherQuickPreferences.trackingColumns;
  const tracking = VOUCHER_TRACKING_COLUMNS.filter(([key]) => columns[key]);
  const custom = (draft.itemCustomFields ?? []).filter(field => field.visible);
  return <article className="quote-document" data-voucher-paper={salesReturn?.paper} ref={ref}>
    <header>
      <div><p className="quote-watermark">Demo document</p><h2>{label}</h2><p>{salesReturn?.businessName ?? 'Sample Business'}</p></div>
      <dl><div><dt>{fieldLabel} No.</dt><dd>{draft.number}</dd></div>
        <div><dt>{fieldLabel} Date</dt><dd>{quotationDateLabel(draft.date)}</dd></div>
        {draft.expiresOn && <div><dt>{invoice ? 'Due Date' : 'Expiry Date'}</dt><dd>{quotationDateLabel(draft.expiresOn)}</dd></div>}
        {invoice && <div><dt>Source Quotation</dt><dd>{sourceNumber}</dd></div>}</dl>
    </header>
    <div className="quote-addresses">
      <div><h3>Bill To</h3><strong>{draft.party?.name}</strong><p>{draft.party?.address}</p>{draft.showPartyPhone !== false && <p>{draft.party?.phone}</p>}</div>
      {draft.shippingAddress && <div><h3>Ship To</h3><p>{draft.shippingAddress}</p></div>}
    </div>
    {draft.customFields?.some(field => field.value) && <dl className="quote-custom-details">
      {draft.customFields.filter(field => field.value).map(field => <div key={field.id}><dt>{field.label}</dt><dd>{field.value}</dd></div>)}
    </dl>}
    <WorkspaceTable embedded tableClassName="quote-document-table" header={<TableHeaderRow columns={['No.', 'Items', 'HSN/SAC', 'Quantity', 'Price/Item', 'Discount', 'Total',
      ...tracking.map(([, label]) => label), ...custom.map(({ id, label }) => ({ id: 'custom-' + id, label }))]} />}>
      {draft.lines.map((line, index) => {
        const priced = totals.lines[index]!;
        return <tr key={line.itemId}><td>{index + 1}</td><td><strong>{line.name}</strong>{line.description && <small>{line.description}</small>}</td>
          <td>{line.hsn || '—'}</td><td>{formatQty(line.qtyMilli)} {line.unit}</td><td>{formatINR(line.ratePaise)}</td>
          <td>{formatINR(priced.discountPaise)}</td><td>{formatINR(priced.totalPaise)}</td>
          {tracking.map(([key]) => <td key={key}>{key === 'batch' ? line.batch || '—' : quotationDateLabel(line[key])}</td>)}
          {custom.map(({ id }) => <td key={id}>{line.customValues?.[id] || '—'}</td>)}</tr>;
      })}
    </WorkspaceTable>
    {!!totals.pricing?.additionalCharges.length && <dl className="quote-document-charges">
      {totals.pricing.additionalCharges.map(charge => <div key={charge.id}>
        <dt>{charge.name}{charge.gstRateBp > 0 ? ' (GST ' + formatScaledInteger(charge.gstRateBp, 2) + '%)' : ''}</dt><dd>{formatINR(charge.totalPaise)}</dd>
      </div>)}
    </dl>}
    <QuotationTotals totals={totals} />
    {salesReturn && <dl className="quote-document-charges">
      {salesReturn.invoiceNumber && <div><dt>Original Invoice</dt><dd>{salesReturn.invoiceNumber}</dd></div>}
      <div><dt>Amount Refunded</dt><dd>{formatINR(salesReturn.refund.amount)}{salesReturn.refund.amount > 0 && ' · ' + salesReturn.refund.mode}</dd></div>
      <div><dt>Balance Amount</dt><dd>{formatINR(sumPaise([totals.totalPaise, -salesReturn.refund.amount]))}</dd></div>
    </dl>}
    {(draft.notes || draft.terms || draft.preparedBy || draft.bankDisplay || draft.paymentQr || draft.signature) && <footer>
      {draft.notes && <div><h3>Notes</h3><p>{draft.notes}</p></div>}
      {draft.terms && <div><h3>Terms &amp; Conditions</h3><p>{draft.terms}</p></div>}
      {draft.preparedBy && <div><h3>Prepared by</h3><p>{draft.preparedBy}</p></div>}
      {(draft.bankDisplay || draft.paymentQr || draft.signature) && <div className="quote-document-assets" data-pdf-keep-together="">
        {draft.bankDisplay && <div><h3>Bank Details</h3><p>{draft.bankDisplay.accountHolderName} · {draft.bankDisplay.bankName}</p>
          <p>Account {draft.bankDisplay.accountNumber} · IFSC {draft.bankDisplay.ifsc}</p></div>}
        {draft.paymentQr && <div><h3>Payment QR</h3><img className="quote-payment-qr" alt="UPI payment QR" src={'data:image/svg+xml,' + encodeURIComponent(draft.paymentQr.svg)} />
          <p>{draft.paymentQr.upiId}</p></div>}
        {draft.signature && <div className="quote-signature">
          {draft.signature.kind === 'image' ? <img src={draft.signature.dataUrl} alt="Signature" /> : <div className="quote-signature-box" />}
          <h3>Authorized Signature</h3>
        </div>}
      </div>}
    </footer>}
  </article>;
}

function shareText(snapshot: QuotationSnapshot) {
  const { draft, totals } = snapshot;
  return ['Demo Quotation #' + draft.number, quotationDateLabel(draft.date),
    draft.expiresOn && 'Valid until ' + quotationDateLabel(draft.expiresOn), draft.party?.name,
    ...draft.lines.map((line, index) => formatQty(line.qtyMilli) + ' ' + line.unit + ' × ' + line.name + ' · ' + formatINR(totals.lines[index]!.totalPaise)),
    ...totals.pricing?.additionalCharges.map(charge => charge.name + ' · ' + formatINR(charge.totalPaise)) ?? [],
    'Total ' + formatINR(totals.totalPaise), draft.notes, draft.terms].filter(Boolean).join('\n');
}

export function QuotationDetail({ record, page, backTo, onConvert, actions, live = false }: {
  record: QuotationRecord; page: 'detail' | 'history' | 'invoice'; backTo: string;
  /** Omitted when this member cannot convert an open quotation. */
  onConvert?: (() => void) | undefined; actions: QuotationActions; live?: boolean;
}) {
  const [selectedId, select] = useState<string>();
  const [shortcuts, setShortcuts] = useState(false);
  const documentRef = useRef<HTMLElement>(null);
  const version = record.versions.find(entry => entry.id === selectedId) ?? record.versions.at(-1)!;
  const invoice = page === 'invoice' ? record.invoice : null;
  const snapshot = invoice?.snapshot ?? (page === 'history' ? version.snapshot : currentQuotation(record));
  const sourceNumber = invoice ? currentQuotation(record).draft.number : undefined;
  const title = invoice ? 'Demo Sales Invoice #' + snapshot.draft.number
    : page === 'history' ? 'Quotation Edit History' : 'Quotation / Estimate #' + snapshot.draft.number;
  return <section className="workspace-list-panel quote-detail quote-voucher-detail">
    <WorkspaceHeader title={title} className="quote-header" headingClassName="quote-heading"
      leading={<WorkspaceBackButton to={backTo} label="Back" className="quote-back" iconSize={17} />}
      badge={page === 'detail' && <QuotationStatus closed={Boolean(record.invoice)} deleted={record.deleted} />}
      actionsClassName="quote-toolbar" actions={<>
        {!record.deleted && page === 'detail' && <QuotationMenu record={record} actions={actions} />}
        <IconButton type="button" variant="neutral" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setShortcuts(true)}><Keyboard size={15} /></IconButton>
      </>} />
    {!live && <QuotationDemoNotice />}
    {page !== 'history' && <VoucherDocumentActions title={title} filename={(invoice ? 'Invoice-' : 'Quotation-') + snapshot.draft.number + '.pdf'}
      preview={documentRef} thermal printContent={<QuotationDocument snapshot={snapshot} sourceNumber={sourceNumber} />}
      share={!invoice ? { name: 'quotation', text: () => shareText(snapshot), copied: 'Quotation text copied.' } : undefined}>
      {page === 'detail' && !record.deleted && onConvert && <Button type="button" variant="primary" className="quote-convert" onClick={onConvert}>
        {record.invoice ? live ? 'View Invoice' : 'View Demo Invoice' : 'Convert to Invoice'}
      </Button>}
    </VoucherDocumentActions>}
    <div className={'quote-preview-area' + (page === 'history' ? ' quote-history-layout' : '')}>
      <div className="quote-document-scroll" role="region" aria-label="Document preview" tabIndex={0}>
        <QuotationDocument snapshot={snapshot} sourceNumber={sourceNumber} ref={documentRef} />
      </div>
      {page === 'history' && <VoucherVersionHistory entries={record.versions} selectedId={version.id} onSelect={select} />}
    </div>
    <KeyboardShortcuts open={shortcuts} onClose={() => setShortcuts(false)} onToggle={() => setShortcuts(value => !value)} groups={quotationShortcuts} />
  </section>;
}
