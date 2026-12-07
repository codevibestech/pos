import { useCallback, useState, useSyncExternalStore } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { CREATE_QUOTATION_PATH, QUOTATIONS_PATH } from '@pos/contracts';
import { invoiceDueDate } from '@pos/domain';
import { AsyncError, ConfirmationDialog, CREATE_SALES_INVOICE_PATH, useUIAction } from '@pos/ui';
import { QuotationDetail, QuotationEditor, QuotationList, QuotationQuickSettings, type QuotationActions } from '@pos/ui/quotations';
import { currentQuotation, quotationDayDifference, quotationDetailPath, type QuotationRecord } from '@pos/ui/quotations/model';
import { useAuth } from '../auth/AuthProvider.tsx';
import { readBusiness } from '../auth/session.ts';
import { useQuotationDemo } from './QuotationDemoProvider.tsx';
import { emptyQuotation, quotationToday } from './quotationDemo.ts';

type Page = 'list' | 'new' | 'edit' | 'duplicate' | 'detail' | 'history' | 'convert' | 'invoice';
const detail = (id: string) => quotationDetailPath(QUOTATIONS_PATH, id);

export default function QuotationPage({ page }: { page: Page }) {
  const { demo, partyWorkspace } = useQuotationDemo();
  const { context } = useAuth();
  const { quoteId } = useParams();
  const data = useSyncExternalStore(demo.subscribe, demo.getSnapshot);
  const record = data.records.find(row => row.id === quoteId);
  const [generation, setGeneration] = useState(0);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [newInvoiceFrom, setNewInvoiceFrom] = useState<string>();
  const [deletion, setDeletion] = useState<QuotationRecord | null>(null);
  const deleteAction = useUIAction();
  const navigate = useNavigate();
  const location = useLocation();
  const today = quotationToday();
  const conversion = page === 'convert' && !!record && !record.deleted && !record.invoice;
  const editorSaved = useCallback((id: string, next: boolean) => {
    if (next) {
      setGeneration(value => value + 1);
      void navigate(CREATE_QUOTATION_PATH, { replace: true });
    } else void navigate(detail(id), { replace: true });
  }, [navigate]);
  const actions: QuotationActions = {
    edit: id => { void navigate(detail(id) + '/edit'); },
    history: id => { void navigate(detail(id) + '/history'); },
    duplicate: id => { void navigate(detail(id) + '/duplicate'); },
    remove: id => setDeletion(data.records.find(row => row.id === id) ?? null),
  };

  let body;
  if (page === 'list') body = <>
    <QuotationList records={data.records} today={today} href={detail} actions={actions}
      onCreate={() => { void navigate(CREATE_QUOTATION_PATH); }} onSettings={() => setSettingsOpen(true)} />
    {settingsOpen && <QuotationQuickSettings initial={data.preferences} partyWorkspace={partyWorkspace}
      onClose={() => setSettingsOpen(false)} onSave={value => demo.savePreferences({ ...value, showPartyPhone: value.showPartyPhone ?? true })} />}
  </>;
  else if (context?.businessId && (page === 'new' || conversion || ((page === 'edit' || page === 'duplicate') && record && !record.deleted && (page !== 'edit' || !record.invoice)))) {
    const editing = page === 'edit';
    const version = record?.versions.at(-1);
    const value = version?.snapshot.draft;
    const number = conversion ? demo.suggestInvoiceNumber() : demo.suggestNumber();
    const duration = conversion ? value?.party?.creditDays ?? null : value?.expiresOn ? quotationDayDifference(value.date, value.expiresOn) : null;
    const initial = value ? editing ? value : { ...value, number, date: today, expiresOn: duration === null ? '' : invoiceDueDate(today, duration) } : emptyQuotation(today, number, data.preferences);
    const scope = { userId: context.userId, businessId: context.businessId };
    body = <QuotationEditor key={page + ':' + (quoteId ?? '') + ':' + generation} initial={initial} editing={editing}
      sourceNumber={conversion ? value?.number : undefined}
      scope={'quotation-demo:' + scope.userId + ':' + scope.businessId} today={today} settingsIndustry={data.preferences.industry}
      accounts={{
        scope: scope.userId + ':' + scope.businessId,
        list: () => readBusiness(scope, async api => (await api.bankAccounts.list()).bankAccounts),
        loadQr: id => readBusiness(scope, async api => (await api.bankAccounts.paymentQr(id)).paymentQr),
      }}
      contacts={data.contacts} partyWorkspace={partyWorkspace} catalog={data.catalog} onContact={demo.upsertContact} onItem={demo.addItem}
      backTo={record ? detail(record.id) : QUOTATIONS_PATH}
      numberTaken={conversion ? demo.invoiceNumberTaken : number => demo.numberTaken(number, editing ? record?.id : undefined)}
      onSave={(snapshot, next) => {
        if (!conversion) return demo.save(snapshot, editing ? record?.id : undefined, version?.id);
        const invoiceId = demo.convert(record.id, version!.id, snapshot);
        if (next) setNewInvoiceFrom(location.key);
        return invoiceId;
      }} {...(!conversion && { onSaved: editorSaved })} />;
  } else if (record?.invoice && page === 'convert') {
    body = <Navigate to={newInvoiceFrom === location.key ? CREATE_SALES_INVOICE_PATH : detail(record.id) + '/invoice'} replace />;
  } else if (record && (!record.deleted || page === 'history') && (page === 'detail' || page === 'history' || (page === 'invoice' && record.invoice))) {
    body = <QuotationDetail key={record.id + ':' + page} record={record} page={page} actions={actions}
      backTo={page === 'detail' || record.deleted ? QUOTATIONS_PATH : detail(record.id)}
      onConvert={() => { void navigate(detail(record.id) + (record.invoice ? '/invoice' : '/convert')); }} />;
  } else body = <AsyncError title="Demo quotation unavailable"><Link to={QUOTATIONS_PATH}>Back to Quotations</Link></AsyncError>;

  return <>{body}{deletion && <ConfirmationDialog title="Delete quotation?" confirmLabel="Delete"
    description={'Quotation #' + currentQuotation(deletion).draft.number + ' will be removed from the demo list.'}
    pending={deleteAction.pending} onClose={() => setDeletion(null)} onConfirm={() => {
      void deleteAction.run(() => {
        demo.remove(deletion.id);
        setDeletion(null);
        if (page !== 'list') void navigate(QUOTATIONS_PATH, { replace: true });
      }, deletion);
    }} />}</>;
}

