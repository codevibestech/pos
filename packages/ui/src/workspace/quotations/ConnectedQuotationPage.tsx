import { useCallback, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { uuidv7 } from 'uuidv7';
import type { createApiClient } from '@pos/api-client';
import { CREATE_QUOTATION_PATH, defaultQuotationPreferences, QUOTATIONS_PATH, type Quotation, type QuotationContact, type QuotationDirectoryContact, type QuotationPreferences } from '@pos/contracts';
import { invoiceDueDate } from '@pos/domain';
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx';
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx';
import { useUIAction } from '../../hooks/useUIAction.ts';
import { workspaceReadPolicy } from '../readPolicy.ts';
import { useWorkspaceUI } from '../useWorkspaceUI.ts';
import type { InvoiceItemCatalog } from '../sales/InvoiceItemPicker.tsx';
import type { VoucherBankActions } from '../sales/VoucherDocumentOptions.tsx';
import { emptyQuotation, quotationToday } from '../demo/quotationDemo.ts';
import { QuotationDetail } from './QuotationDocument.tsx';
import { QuotationEditor } from './QuotationEditor.tsx';
import { QuotationList, type QuotationActions } from './QuotationList.tsx';
import { QuotationQuickSettings } from './QuotationQuickSettings.tsx';
import { quotationDocumentDraft, quotationRecord } from './quotationRecord.ts';
import { currentQuotation, quotationDayDifference, quotationDetailPath, type QuotationRecord } from './quotationViewModel.ts';

export type QuotationClient = ReturnType<typeof createApiClient>['quotations'];
/** App-owned data for saved quotations: the HTTP client on Web, the local workspace on desktop. */
export type QuotationWorkspace = {
  /** Query/cache scope, normally `userId:businessId`. */
  scope: string;
  canWrite: boolean;
  client: QuotationClient;
  /** Party summaries for the Bill To picker; picking one reads its full details. */
  loadContacts: () => Promise<QuotationDirectoryContact[]>;
  loadContact: (id: string) => Promise<QuotationContact>;
  loadCatalog: () => Promise<InvoiceItemCatalog>;
  accounts?: VoucherBankActions | undefined;
  /** Runs before a create, e.g. registering the Web browser as a numbering device. */
  prepareCreate?: (() => Promise<void>) | undefined;
  /** The Sales invoice editor, prefilled from this quotation (see `quotationConversionHref`). */
  convertHref: (quote: Quotation) => string;
  invoiceHref: (invoiceId: string) => string;
};
type Page = 'list' | 'new' | 'edit' | 'duplicate' | 'detail' | 'history' | 'convert' | 'invoice';
const detail = (id: string) => quotationDetailPath(QUOTATIONS_PATH, id);
/** Shown in the editor until the device series issues the real number on save. */
export const PENDING_QUOTATION_NUMBER = 'Assigned when saved';
/** Sales invoice editor URL that converts this quotation, with its party preselected. */
export const quotationConversionHref = (createInvoicePath: string, quote: Quotation) =>
  createInvoicePath + '?' + new URLSearchParams({ quotationId: quote.id, partyId: quote.partyId }).toString();
export const quotationQueryKey = (scope: string) => ['quotations', scope] as const;

async function listAll(client: QuotationClient) {
  const records: Awaited<ReturnType<QuotationClient['list']>>['quotations'] = [];
  for (let offset: number | null = 0; offset !== null;) {
    const page = await client.list({ limit: 200, offset });
    records.push(...page.quotations);
    offset = page.nextOffset;
  }
  return records;
}

export function ConnectedQuotationPage({ page, workspace }: { page: Page; workspace: QuotationWorkspace }) {
  const { scope, client, canWrite } = workspace;
  const { quoteId } = useParams();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const partyWorkspace = useWorkspaceUI();
  const today = quotationToday();
  const key = quotationQueryKey(scope);
  const single = page !== 'list' && page !== 'new';
  const list = useQuery({ ...workspaceReadPolicy, queryKey: [...key, 'list'], enabled: page === 'list', queryFn: () => listAll(client) });
  const quote = useQuery({ ...workspaceReadPolicy, queryKey: [...key, 'detail', quoteId], enabled: single && !!quoteId, queryFn: () => client.get(quoteId!) });
  const editing = page === 'new' || page === 'edit' || page === 'duplicate';
  const contacts = useQuery({ ...workspaceReadPolicy, queryKey: [...key, 'contacts'], enabled: editing && canWrite, queryFn: workspace.loadContacts });
  const catalog = useQuery({ ...workspaceReadPolicy, queryKey: [...key, 'catalog'], enabled: editing && canWrite, queryFn: workspace.loadCatalog });
  // shortcut: list Quick Settings last for this session only; persist them when quotation preferences get a server home.
  const [preferences, setPreferences] = useState<QuotationPreferences>(defaultQuotationPreferences);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [generation, setGeneration] = useState(0);
  const [cancelling, setCancelling] = useState<{ id: string; version: number; number: string } | null>(null);
  const cancelAction = useUIAction();
  // One ID pair per unsaved quotation, so a retry after a lost response replays instead of duplicating.
  const pendingIds = useRef<{ id: string; mutationId: string } | null>(null);
  const refresh = useCallback(() => cache.invalidateQueries({ queryKey: key }), [cache, key]);
  const editorSaved = useCallback((id: string, next: boolean) => {
    if (next) { setGeneration(value => value + 1); void navigate(CREATE_QUOTATION_PATH, { replace: true }); }
    else void navigate(detail(id), { replace: true });
  }, [navigate]);
  const versionOf = (id: string) => (list.data?.find(row => row.id === id) ?? (quote.data?.id === id ? quote.data : undefined));
  const actions: QuotationActions = canWrite ? {
    edit: id => { void navigate(detail(id) + '/edit'); },
    history: id => { void navigate(detail(id) + '/history'); },
    duplicate: id => { void navigate(detail(id) + '/duplicate'); },
    remove: id => { const row = versionOf(id); if (row) setCancelling({ id, version: row.version, number: row.number }); },
  } : { history: id => { void navigate(detail(id) + '/history'); } };

  const retry = (query: { refetch: () => unknown }) => () => { void query.refetch(); };
  const back = <Link to={QUOTATIONS_PATH}>Back to Quotations</Link>;
  let body;
  if (page === 'list') {
    if (list.isError || list.isPaused) body = <AsyncError title="Could not load quotations." onRetry={retry(list)} />;
    else if (!list.data) body = <ContentSkeleton label="Loading quotations" />;
    else body = <>
      <QuotationList live records={list.data.map(row => quotationRecord(row))} today={today} href={detail} actions={actions}
        onCreate={canWrite ? () => { void navigate(CREATE_QUOTATION_PATH); } : undefined} onSettings={() => setSettingsOpen(true)} />
      {settingsOpen && <QuotationQuickSettings initial={preferences} partyWorkspace={partyWorkspace}
        onClose={() => setSettingsOpen(false)} onSave={value => setPreferences({ ...value, showPartyPhone: value.showPartyPhone ?? true })} />}
    </>;
  } else if (single && (quote.isError || quote.isPaused)) body = <AsyncError title="Could not load this quotation." onRetry={retry(quote)}>{back}</AsyncError>;
  else if (single && !quote.data) body = <ContentSkeleton label="Loading quotation" />;
  else if (editing && !canWrite) body = <AsyncError title="Only the business owner can change quotations.">{back}</AsyncError>;
  else if (editing && (contacts.isError || catalog.isError)) body = <AsyncError title="Could not load parties and items." onRetry={() => { void contacts.refetch(); void catalog.refetch(); }}>{back}</AsyncError>;
  else if (editing && (!contacts.data || !catalog.data)) body = <ContentSkeleton label="Loading quotation editor" />;
  else if (editing) {
    const saved = quote.data;
    const record = saved && quotationRecord(saved);
    if (record && (record.deleted || (page === 'edit' && record.invoice))) body = <Navigate to={detail(record.id)} replace />;
    else {
      const value = record && currentQuotation(record).draft;
      const duration = value?.expiresOn ? quotationDayDifference(value.date, value.expiresOn) : null;
      const initial = !value ? emptyQuotation(today, PENDING_QUOTATION_NUMBER, preferences)
        : page === 'edit' ? value
        : { ...value, number: PENDING_QUOTATION_NUMBER, date: today, expiresOn: duration === null ? '' : invoiceDueDate(today, duration) };
      body = <QuotationEditor live key={page + ':' + (quoteId ?? '') + ':' + generation} initial={initial} editing={page === 'edit'}
        scope={'quotations:' + scope} today={today} settingsIndustry={preferences.industry}
        {...(workspace.accounts ? { accounts: workspace.accounts } : {})}
        contacts={contacts.data!} resolveContact={workspace.loadContact} partyWorkspace={partyWorkspace} catalog={catalog.data!}
        backTo={record ? detail(record.id) : QUOTATIONS_PATH} numberTaken={() => false}
        onSave={async snapshot => {
          const draft = quotationDocumentDraft(snapshot.draft);
          let result;
          if (page === 'edit' && saved) result = await client.update(saved.id, { mutationId: uuidv7(), baseVersion: saved.version, draft });
          else {
            await workspace.prepareCreate?.();
            pendingIds.current ??= { id: uuidv7(), mutationId: uuidv7() };
            result = await client.create({ ...pendingIds.current, draft });
            pendingIds.current = null;
          }
          cache.setQueryData([...key, 'detail', result.id], result);
          void refresh();
          return result.id;
        }} onSaved={editorSaved} />;
    }
  } else {
    const saved = quote.data!;
    const record: QuotationRecord = quotationRecord(saved);
    if (page === 'convert') body = saved.invoiceId ? <Navigate to={workspace.invoiceHref(saved.invoiceId)} replace />
      : saved.status === 'open' && canWrite ? <Navigate to={workspace.convertHref(saved)} replace /> : <Navigate to={detail(saved.id)} replace />;
    else if (page === 'invoice') body = <Navigate to={saved.invoiceId ? workspace.invoiceHref(saved.invoiceId) : detail(saved.id)} replace />;
    else if (record.deleted && page !== 'history') body = <QuotationDetail live key={record.id + ':history'} record={record} page="history" actions={actions} backTo={QUOTATIONS_PATH} />;
    else body = <QuotationDetail live key={record.id + ':' + page} record={record} page={page as 'detail' | 'history'} actions={actions}
      backTo={page === 'detail' || record.deleted ? QUOTATIONS_PATH : detail(record.id)}
      onConvert={saved.invoiceId ? () => { void navigate(workspace.invoiceHref(saved.invoiceId!)); }
        : canWrite ? () => { void navigate(workspace.convertHref(saved)); } : undefined} />;
  }

  return <>{body}{cancelling && <ConfirmationDialog title="Delete quotation?" confirmLabel="Delete"
    description={'Quotation #' + cancelling.number + ' will be closed and hidden from the list. Its number stays used and its history is kept.'}
    pending={cancelAction.pending} onClose={() => setCancelling(null)} onConfirm={() => {
      void cancelAction.run(async () => {
        const result = await client.cancel(cancelling.id, { mutationId: uuidv7(), baseVersion: cancelling.version });
        cache.setQueryData([...key, 'detail', result.id], result);
        await refresh();
        setCancelling(null);
        if (page !== 'list') void navigate(QUOTATIONS_PATH, { replace: true });
        return true;
      }, cancelling);
    }} />}</>;
}
