import { useCallback, useState, useSyncExternalStore } from 'react';
import { generatePath, Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { PAYMENT_IN_PATH, SALES_RETURNS_PATH } from '@pos/contracts';
import { AsyncError, ConfirmationDialog, SalesInvoiceDetailView, toast, useUIAction } from '@pos/ui';
import { QuotationEditor, QuotationQuickSettings } from '@pos/ui/quotations';
import { PaymentInEditor, PaymentInSettings, SalesVoucherDetail, SalesVoucherList, type SalesVoucherActions } from '@pos/ui/sales-vouchers';
import { currentDemoVoucher } from '@pos/ui/sales-vouchers/model';
import { DEMO_SALES_INVOICE_DETAIL_PATH } from '../../config.ts';
import { useAuth } from '../auth/AuthProvider.tsx';
import { useQuotationDemo } from '../quotations/QuotationDemoProvider.tsx';
import { emptyQuotation, quotationToday } from '../quotations/quotationDemo.ts';
import { useSalesVoucherDemo } from './SalesVoucherDemoProvider.tsx';

type Page = 'list' | 'new' | 'detail' | 'edit' | 'history' | 'duplicate';
const paymentDetailHref = (id: string) => PAYMENT_IN_PATH + '/view/' + id;

export function SettledInvoicePage() {
  const { invoiceId = '' } = useParams();
  const [query] = useSearchParams();
  const { context } = useAuth();
  const demo = useSalesVoucherDemo();
  useSyncExternalStore(demo.subscribe, demo.getSnapshot);
  const invoice = context?.businessId ? demo.invoiceDetail(invoiceId) : undefined;
  if (!invoice) return <AsyncError title="Demo invoice unavailable"><Link to={PAYMENT_IN_PATH}>Back to Payment In</Link></AsyncError>;

  const source = invoice.history.find(entry => entry.id === query.get('payment'));
  return <SalesInvoiceDetailView key={invoiceId} invoiceId={invoiceId} businessName="Sample Business"
    data={invoice.data} preview loading={false} failed={false} onRetry={() => {}}
    paymentHistory={invoice.history.map(entry => ({ ...entry, href: paymentDetailHref(entry.id) }))}
    backTo={{ to: source ? paymentDetailHref(source.id) : PAYMENT_IN_PATH, label: 'Back to Payment In' }} />;
}

export default function SalesVoucherPage({ kind, page }: { kind: 'payment' | 'return'; page: Page }) {
  const isPayment = kind === 'payment';
  const base = isPayment ? PAYMENT_IN_PATH : SALES_RETURNS_PATH;
  const { context } = useAuth();
  const { voucherId } = useParams();
  const navigate = useNavigate();
  const demo = useSalesVoucherDemo();
  const { demo: directory, partyWorkspace } = useQuotationDemo();
  const { contacts, catalog } = useSyncExternalStore(directory.subscribe, directory.getSnapshot);
  const data = useSyncExternalStore(demo.subscribe, demo.getSnapshot);
  const [generation, setGeneration] = useState(0);
  const [settings, setSettings] = useState(false);
  const [deletion, setDeletion] = useState<{ id: string; number: string } | null>(null);
  const deleteAction = useUIAction();
  const today = quotationToday();
  const payment = isPayment ? data.payments.find(row => row.id === voucherId) : undefined;
  const returned = !isPayment ? data.returns.find(row => row.id === voucherId) : undefined;
  const record = payment ?? returned;
  const newest = record?.versions.at(-1);
  const label = isPayment ? 'Payment In' : 'Sales Return';
  const href = useCallback((id: string) => base + '/view/' + id, [base]);
  const navigateSaved = useCallback((id: string, next = false) => {
    toast.success(label + ' saved for this demo session.');
    if (next) {
      setGeneration(value => value + 1);
      void navigate(base + '/create', { replace: true });
    } else void navigate(href(id), { replace: true });
  }, [base, href, label, navigate]);
  const actions: SalesVoucherActions = { href, onDelete: id => {
    const receipt = data.payments.find(row => row.id === id);
    const credit = data.returns.find(row => row.id === id);
    if (isPayment && receipt && !receipt.deleted) setDeletion({ id, number: currentDemoVoucher(receipt).number });
    if (!isPayment && credit && !credit.deleted) setDeletion({ id, number: currentDemoVoucher(credit).draft.number });
  } };
  const returnDraft = returned && currentDemoVoucher(returned);
  const edit = page === 'edit';
  let content;

  if (!context?.businessId) return <AsyncError title="Select a business to open this demo." />;

  if (page === 'list') {
    content = <SalesVoucherList key={kind} data={isPayment ? { kind, records: data.payments } : { kind, records: data.returns }}
      today={today} actions={actions} invoiceNumber={demo.invoiceNumber}
      onCreate={() => { void navigate(base + '/create'); }} onSettings={() => setSettings(true)} />;
  } else if (isPayment && (page === 'new' || edit && payment && !payment.deleted)) {
    const id = edit ? payment?.id : undefined;
    content = <PaymentInEditor key={page + ':' + (id ?? '')} initial={edit && payment ? currentDemoVoucher(payment) : undefined}
      backTo={id ? href(id) : base} today={today} contacts={contacts} invoices={demo.paymentInvoices(id)}
      partyWorkspace={partyWorkspace} number={demo.paymentNumber()} numbering={data.paymentNumbering}
      numberTaken={number => demo.paymentNumberTaken(number, id)}
      onContact={directory.upsertContact} onSettings={demo.setPaymentNumbering}
      onSave={value => demo.savePayment(value, id, newest?.id)} onSaved={navigateSaved} />;
  } else if (!isPayment && (page === 'new' || returned && !returned.deleted && (edit || page === 'duplicate' && !returnDraft?.invoiceId))) {
    const id = edit ? returned?.id : undefined;
    const blank = { ...emptyQuotation(today, demo.returnNumber(), data.returnPreferences), terms: '' };
    const initial = returnDraft ? edit ? returnDraft.draft : { ...returnDraft.draft, date: today, number: blank.number } : blank;
    content = <QuotationEditor key={page + ':' + (voucherId ?? '') + ':' + generation} initial={initial} editing={edit}
      today={today} backTo={returned ? href(returned.id) : base} scope={'sales-return-demo:' + context.userId + ':' + context.businessId}
      contacts={contacts} partyWorkspace={partyWorkspace} catalog={catalog} onContact={directory.upsertContact} onItem={directory.addItem}
      numberTaken={number => demo.returnNumberTaken(number, id)} settingsIndustry={data.returnPreferences.industry}
      salesReturn={{
        initial: edit ? returnDraft : returnDraft && { ...returnDraft, refund: { amount: 0, mode: 'Cash' } },
        invoices: demo.returnInvoices(id), businessName: 'Sample Business',
        numbering: data.returnPreferences.numbering,
        onNumbering: numbering => demo.setReturnPreferences({ ...data.returnPreferences, numbering }),
      }}
      onSave={(snapshot, _next, settlement) => {
        if (!settlement) throw new Error('Review return settlement.');
        return demo.saveReturn({ ...snapshot, ...settlement }, id, newest?.id);
      }} onSaved={navigateSaved} />;
  } else if (page === 'detail' && record && !record.deleted || page === 'history' && returned) {
    content = <SalesVoucherDetail key={kind + ':' + voucherId + ':' + page}
      data={payment ? { kind: 'payment', record: payment } : { kind: 'return', record: returned! }}
      actions={actions} invoiceNumber={demo.invoiceNumber} history={page === 'history'}
      invoiceHref={payment ? invoiceId => generatePath(DEMO_SALES_INVOICE_DETAIL_PATH, { invoiceId }) + '?' + new URLSearchParams({ payment: payment.id }) : undefined}
      backTo={page === 'history' && !record?.deleted ? href(voucherId!) : base} />;
  } else content = <AsyncError title={label + ' demo voucher unavailable'}><Link to={base}>Back to {label}</Link></AsyncError>;

  return <>{content}
    {page === 'list' && settings && (isPayment ? <PaymentInSettings initial={data.paymentNumbering} onSave={demo.setPaymentNumbering} onClose={() => setSettings(false)} /> :
      <QuotationQuickSettings documentName="Sales Return" initial={data.returnPreferences} partyWorkspace={partyWorkspace}
        onClose={() => setSettings(false)} onSave={value => demo.setReturnPreferences({ ...value, showPartyPhone: value.showPartyPhone ?? true })} />)}
    {deletion && <ConfirmationDialog title={'Delete ' + label + '?'} confirmLabel="Delete"
      description={label + ' #' + deletion.number + ' will be removed from the demo list.'} pending={deleteAction.pending} onClose={() => setDeletion(null)}
      onConfirm={() => { void deleteAction.run(() => {
        if (!demo.remove(kind, deletion.id)) return false;
        setDeletion(null);
        toast.success(label + ' removed from the demo.');
        if (page !== 'list') void navigate(base, { replace: true });
        return true;
      }, deletion); }} />}
  </>;
}

