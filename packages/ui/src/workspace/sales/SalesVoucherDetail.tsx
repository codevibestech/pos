import { useRef, useState, type Ref } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Keyboard, LayoutTemplate, Pencil, Trash2, Truck } from 'lucide-react';
import { formatINR, sumPaise } from '@pos/domain';
import { Button, IconButton } from '../../components/Button.tsx';
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx';
import { Modal } from '../../components/Modal.tsx';
import { VoucherVersionHistory } from '../../components/VoucherVersionHistory.tsx';
import { WorkspaceBackButton } from '../../components/WorkspaceBackButton.tsx';
import { WorkspaceDetailCard, WorkspaceDetailValues } from '../../components/WorkspaceDetailCard.tsx';
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx';
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx';
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts';
import { QuotationDocument } from '../quotations/QuotationDocument.tsx';
import { QuotationDemoNotice } from '../quotations/QuotationList.tsx';
import { quotationDateLabel } from '../quotations/quotationViewModel.ts';
import { SalesReturnStatus, SalesVoucherMenu, type SalesVoucherActions } from './SalesVoucherList.tsx';
import { VoucherDocumentActions } from './VoucherDocumentActions.tsx';
import { currentDemoVoucher, type DemoVoucherRecord, type PaymentInSnapshot, type SalesReturnSnapshot } from './salesVoucherPreview.ts';

function PaymentReceipt({ value, ref, invoiceHref }: {
  value: PaymentInSnapshot; ref?: Ref<HTMLElement> | undefined; invoiceHref?: ((id: string) => string) | undefined;
}) {
  const advance = sumPaise([value.received, ...value.allocations.map(row => -row.received)]);
  return <article ref={ref} className="payment-receipt">
    <header className="payment-receipt-heading"><p className="quote-watermark">Demo receipt</p><h2>Payment In #{value.number}</h2></header>
    <WorkspaceDetailCard title="Payment Details">
      <WorkspaceDetailValues items={[
        ['Party Name', value.party.name], ['Payment Date', quotationDateLabel(value.date)],
        ['Amount Received', formatINR(value.received)], ['Payment In Discount', formatINR(value.discount)],
        ['Payment Mode', value.mode], ['Notes', value.notes],
        ...(advance > 0 ? [['Unallocated Advance', formatINR(advance)] as const] : []),
      ]} />
    </WorkspaceDetailCard>
    <WorkspaceDetailCard title="Invoices settled with this payment">
      <WorkspaceTable label="Settled invoices" className="quote-table-region" tableClassName="quote-table" header={<TableHeaderRow columns={[
        'Date', 'Invoice Number', 'Invoice Amount', 'TDS', 'Discount', 'Amount Received', 'Balance Amount',
      ]} />}>
        {value.allocations.map(row => {
          const invoice = value.invoices.find(entry => entry.id === row.invoiceId);
          if (!invoice) return null;
          return <tr key={row.invoiceId} className={invoiceHref ? 'quote-link-row' : undefined}>
            <td>{quotationDateLabel(invoice.date)}</td>
            <td>{invoiceHref ? <Link to={invoiceHref(invoice.id)} className="quote-row-link" aria-label={'View Sales Invoice ' + invoice.number}>
              {invoice.number}
            </Link> : invoice.number}</td>
            <td>{formatINR(invoice.total)}</td><td>{formatINR(0)}</td>
            <td>{formatINR(row.discount)}</td><td>{formatINR(row.received)}</td><td>{formatINR(sumPaise([invoice.balance, -row.received, -row.discount]))}</td>
          </tr>;
        })}
        {!value.allocations.length && <tr><td colSpan={7} className="quote-empty">This payment was recorded as an advance.</td></tr>}
      </WorkspaceTable>
    </WorkspaceDetailCard>
  </article>;
}

export function SalesVoucherDetail({ data, actions, backTo, invoiceNumber, invoiceHref, history = false }: {
  data: { kind: 'payment'; record: DemoVoucherRecord<PaymentInSnapshot> } |
    { kind: 'return'; record: DemoVoucherRecord<SalesReturnSnapshot> };
  actions: SalesVoucherActions; backTo: string; invoiceNumber: (id: string) => string; history?: boolean;
  invoiceHref?: ((id: string) => string) | undefined;
}) {
  const { record } = data;
  const navigate = useNavigate();
  const [selectedId, select] = useState<string>();
  const [shortcuts, setShortcuts] = useState(false);
  const [fiscal, setFiscal] = useState<'E-way Bill' | 'e-Invoice' | null>(null);
  const [themesOpen, setThemesOpen] = useState(false);
  const [paper, setPaper] = useState<'standard' | 'compact'>('standard');
  const ref = useRef<HTMLElement>(null);
  const preview = data.kind === 'payment' ? currentDemoVoucher(data.record) :
    data.record.versions.find(version => history && version.id === selectedId)?.snapshot ?? currentDemoVoucher(data.record);
  const payment = 'received' in preview;
  const label = payment ? 'Payment In' : 'Sales Return';
  const number = payment ? preview.number : preview.draft.number;
  const title = history ? 'Sales Return Edit History' : label + ' #' + number;
  const source = payment ? '' : invoiceNumber(preview.invoiceId);
  const renderDocument = (documentRef?: Ref<HTMLElement>) => payment ? <PaymentReceipt value={preview} ref={documentRef} invoiceHref={documentRef ? invoiceHref : undefined} /> :
    <QuotationDocument snapshot={preview} ref={documentRef} salesReturn={{ invoiceNumber: source, refund: preview.refund, businessName: 'Sample Business', paper }} />;
  return <section className="workspace-list-panel quote-detail quote-voucher-detail sales-voucher-panel">
    <WorkspaceHeader title={title} className="quote-header" headingClassName="quote-heading" actionsClassName="quote-toolbar"
      leading={<WorkspaceBackButton to={backTo} label="Back" className="quote-back" />}
      badge={!payment && !history && <SalesReturnStatus value={preview} />}
      actions={<>
        {!history && (payment ? <>
          <Button type="button" variant="neutral" onClick={() => { void navigate(actions.href(record.id) + '/edit'); }}><Pencil size={15} />Edit</Button>
          <IconButton type="button" variant="neutral" aria-label="Delete Payment In" title="Delete Payment In" onClick={() => actions.onDelete(record.id)}><Trash2 size={15} /></IconButton>
        </> : <SalesVoucherMenu id={record.id} number={number} actions={actions} returnVoucher linked={Boolean(preview.invoiceId)} />)}
        <IconButton type="button" variant="neutral" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setShortcuts(true)}><Keyboard size={16} /></IconButton>
      </>} />
    <QuotationDemoNotice />
    {!history && <VoucherDocumentActions title={title} filename={label.replaceAll(' ', '-') + '-' + number + '.pdf'}
      preview={ref} thermal={!payment} printContent={renderDocument()}
      share={{ name: label.toLowerCase(), text: () => [
        'Demo ' + title, quotationDateLabel(payment ? preview.date : preview.draft.date),
        payment ? preview.party.name : preview.draft.party?.name,
        payment ? 'Received ' + formatINR(preview.received) + ' via ' + preview.mode : 'Total ' + formatINR(preview.totals.totalPaise),
        payment ? preview.notes : preview.draft.notes,
      ].filter(Boolean).join('\n'), copied: label + ' text copied.' }}>
      {!payment && <>
        <Button type="button" variant="neutral" onClick={() => setFiscal('E-way Bill')}><Truck size={15} />Generate E-way Bill</Button>
        <Button type="button" variant="neutral" onClick={() => setFiscal('e-Invoice')}><FileText size={15} />Generate e-Invoice</Button>
        <Button type="button" variant="neutral" onClick={() => setThemesOpen(true)}><LayoutTemplate size={15} />Browse themes</Button>
      </>}
    </VoucherDocumentActions>}
    <div className={'quote-preview-area' + (history ? ' quote-history-layout' : '')}>
      <div className="quote-document-scroll" role="region" aria-label={payment ? 'Payment details' : 'Document preview'} tabIndex={0}>
        {renderDocument(ref)}
      </div>
      {history && <VoucherVersionHistory entries={record.versions} selectedId={selectedId ?? record.versions.at(-1)!.id} onSelect={select} />}
    </div>
    {themesOpen && <Modal title="Sales Return Themes" onClose={() => setThemesOpen(false)}>
      <div className="pos-modal-content">
        <p className="text-xs text-ink-muted">Choose the layout for this preview and its PDF or printout.</p>
        <div className="flex flex-wrap gap-2">
          {(['standard', 'compact'] as const).map(theme => <Button type="button" key={theme}
            variant={paper === theme ? 'primary' : 'neutral'} aria-pressed={paper === theme}
            onClick={() => { setPaper(theme); setThemesOpen(false); }}>
            {theme === 'standard' ? 'Standard' : 'Compact'}
          </Button>)}
        </div>
      </div>
    </Modal>}
    {fiscal && <Modal title={'Generate ' + fiscal} onClose={() => setFiscal(null)}>
      <div className="pos-modal-content text-sm">
        <WorkspaceDetailValues items={[[label + ' Number', number], ['Linked Invoice', source || '—']]} />
        <p>Generation requires a connected GST account and a posted return.</p>
        <Button type="button" variant="neutral" className="justify-self-end" onClick={() => setFiscal(null)}>Close</Button>
      </div>
    </Modal>}
    <KeyboardShortcuts open={shortcuts} onClose={() => setShortcuts(false)} onToggle={() => setShortcuts(value => !value)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>;
}

