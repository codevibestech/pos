import { useState } from 'react';
import { ArrowDown, ArrowUp, Keyboard, Plus, Search, Settings, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { calendarDaySchema } from '@pos/contracts';
import { formatINR } from '@pos/domain';
import { Button, IconButton } from '../../components/Button.tsx';
import { FormSelect } from '../../components/FormControls.tsx';
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx';
import { PagePagination } from '../../components/Pagination.tsx';
import { WorkspaceDirectorySearch } from '../../components/WorkspaceDirectory.tsx';
import { WorkspaceFilterSection } from '../../components/WorkspaceFilters.tsx';
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx';
import { WorkspaceTable } from '../../components/WorkspaceTable.tsx';
import { DateRangeFilter } from '../DateRangeFilter.tsx';
import { workspaceDateRange } from '../dateRange.ts';
import { currentQuotation, quotationDateLabel, quotationDayDifference, type QuotationRecord } from './quotationViewModel.ts';
import { QuotationActionMenu } from './QuotationActionMenu.tsx';
import './quotations.css';

export const quotationShortcuts = [{ title: 'Quotations', items: [{ label: 'Create Quotation', keys: ['Alt', 'Q'] }] }] as const;
const pageSize = 25;

export function QuotationPageHeader({ onSettings, onShortcuts }: { onSettings: () => void; onShortcuts: () => void }) {
  return <WorkspaceHeader title="Quotation / Estimate" titleId="quotations-title" className="quote-header"
    actionsClassName="quote-toolbar" actions={<>
      <IconButton type="button" variant="neutral" aria-haspopup="dialog" aria-label="Quick quotation settings" title="Quick Settings" onClick={onSettings}><Settings size={15} /></IconButton>
      <IconButton type="button" variant="neutral" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={onShortcuts}><Keyboard size={15} /></IconButton>
    </>} />;
}

export function QuotationStatus({ closed, deleted }: { closed: boolean; deleted?: boolean }) {
  return <span className="quote-status" data-status={deleted ? 'deleted' : closed ? 'closed' : 'open'}>{deleted ? 'Deleted' : closed ? 'Closed' : 'Open'}</span>;
}

/** Omit edit, duplicate and remove for read-only members. */
export type QuotationActions = { edit?: (id: string) => void; history: (id: string) => void; duplicate?: (id: string) => void; remove?: (id: string) => void };
export function QuotationMenu({ record, actions }: { record: QuotationRecord; actions: QuotationActions }) {
  const id = record.id;
  return <QuotationActionMenu label={'Actions for quotation ' + currentQuotation(record).draft.number}
    onEdit={record.invoice || !actions.edit ? undefined : () => actions.edit?.(id)} onHistory={() => actions.history(id)}
    onDuplicate={actions.duplicate && (() => actions.duplicate?.(id))} onDelete={record.invoice || !actions.remove ? undefined : () => actions.remove?.(id)} />;
}

export function QuotationDemoNotice() {
  return <p className="quote-notice">Demo workspace. Use sample details. Changes last until you reload or switch workspaces.</p>;
}

export function QuotationList({ records, today, href, onCreate, onSettings, actions, live = false }: {
  records: readonly QuotationRecord[]; today: string; href: (id: string) => string;
  onCreate?: (() => void) | undefined; onSettings: () => void; actions: QuotationActions; live?: boolean;
}) {
  const [period, setPeriod] = useState('Last 365 Days');
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [status, setStatus] = useState('open');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchType, setSearchType] = useState('name');
  const [search, setSearch] = useState('');
  const [descending, setDescending] = useState(true);
  const [page, setPage] = useState(1);
  const [shortcuts, setShortcuts] = useState(false);

  const range = workspaceDateRange(period, today, from, to);
  const invalidRange = period === 'Custom' && (!calendarDaySchema.safeParse(from).success || !calendarDaySchema.safeParse(to).success || from > to);
  const term = search.trim().toLowerCase();
  const rows = invalidRange ? [] : records.filter(record => {
    if (record.deleted || (status === 'open' && record.invoice) || (status === 'closed' && !record.invoice)) return false;
    const { date, number, party } = currentQuotation(record).draft;
    const values = searchType === 'phone' ? [party?.phone] : [number, party?.name];
    return date >= range.from && date <= range.to && (!term || values.some(value => value?.toLowerCase().includes(term)));
  }).sort((left, right) => {
    const a = currentQuotation(left).draft;
    const b = currentQuotation(right).draft;
    return (descending ? -1 : 1) * (a.date.localeCompare(b.date) || a.number.localeCompare(b.number, 'en', { numeric: true }));
  });
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));

  return <section aria-labelledby="quotations-title" className="workspace-list-panel quote-list">
    <QuotationPageHeader onSettings={onSettings} onShortcuts={() => setShortcuts(true)} />
    {!live && <QuotationDemoNotice />}
    <WorkspaceFilterSection label="Quotation filters" actions={onCreate && <Button type="button" variant="primary" onClick={onCreate}><Plus size={15} />Create Quotation</Button>}>
      {searchOpen ? <div className="quote-search">
        <WorkspaceDirectorySearch label="Search Quotation" value={search} inputProps={{ type: 'search', autoFocus: true }}
          onChange={value => { setSearch(value); setPage(1); }} />
        <FormSelect aria-label="Search by" value={searchType} onChange={event => { setSearchType(event.target.value); setPage(1); }}>
          <option value="name">Quotation No. &amp; Party name</option><option value="phone">Mobile Number</option>
        </FormSelect>
        <IconButton type="button" variant="neutral" aria-label="Close search" title="Clear and close search" onClick={() => { setSearchOpen(false); setSearch(''); setPage(1); }}><X size={15} /></IconButton>
      </div> : <IconButton type="button" variant="neutral" aria-label="Search quotations" title="Search quotations" onClick={() => setSearchOpen(true)}><Search size={15} /></IconButton>}
      <DateRangeFilter label="Quotation date range" fromLabel="Quotation from date" toLabel="Quotation to date"
        period={period} from={from} to={to} invalid={invalidRange} constrainDates allowAllDates={false}
        onPeriodChange={value => { setPeriod(value); setPage(1); }} onFromChange={value => { setFrom(value); setPage(1); }} onToChange={value => { setTo(value); setPage(1); }} />
      <FormSelect aria-label="Quotation status" value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="all">Show All Quotations</option><option value="open">Show Open Quotations</option><option value="closed">Show Closed Quotations</option>
      </FormSelect>
    </WorkspaceFilterSection>
    {invalidRange && <p role="alert" className="quote-error">Enter both dates and choose an end date on or after the start date.</p>}
    <WorkspaceTable label="Quotations" className="quote-table-region" tableClassName="quote-table" caption="Quotation results" header={<tr>
      <th scope="col" aria-sort={descending ? 'descending' : 'ascending'}><Button type="button" aria-label="Sort by date" onClick={() => { setDescending(value => !value); setPage(1); }}>Date {descending ? <ArrowDown size={13} /> : <ArrowUp size={13} />}</Button></th>
      <th scope="col">Quotation Number</th><th scope="col">Party Name</th><th scope="col">Due In</th><th scope="col" className="quote-money">Amount</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th>
    </tr>}>
      {rows.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(record => {
        const { draft, totals } = currentQuotation(record);
        const remaining = draft.expiresOn && !record.invoice ? quotationDayDifference(today, draft.expiresOn) : null;
        return <tr key={record.id} className="quote-link-row">
          <td>{quotationDateLabel(draft.date)}</td>
          <td><Link to={href(record.id)} className="quote-row-link" aria-label={'View quotation ' + draft.number}>{draft.number}</Link></td>
          <td>{draft.party?.name}</td>
          <td className={remaining !== null && remaining < 0 ? 'text-danger' : undefined}>{remaining === null ? '—' : remaining < 0
            ? 'Overdue by ' + Math.abs(remaining) + (remaining === -1 ? ' day' : ' days')
            : remaining === 0 ? 'Due today' : remaining + (remaining === 1 ? ' day' : ' days')}</td>
          <td className="quote-money">{formatINR(totals.totalPaise)}</td>
          <td><QuotationStatus closed={Boolean(record.invoice)} /></td><td><QuotationMenu record={record} actions={actions} /></td>
        </tr>;
      })}
      {!rows.length && <tr><td colSpan={7} className="quote-empty">{invalidRange ? 'Choose a valid date range.' : 'No quotations match these filters.'}</td></tr>}
    </WorkspaceTable>
    {rows.length > pageSize && <PagePagination page={currentPage} pageInfo={{ perPage: pageSize, totalCount: rows.length }} maxPage={Math.ceil(rows.length / pageSize)}
      onPageChange={setPage} status={`Page ${currentPage} of ${Math.ceil(rows.length / pageSize)}`} />}
    <KeyboardShortcuts open={shortcuts} onClose={() => setShortcuts(false)} onToggle={() => setShortcuts(value => !value)} groups={quotationShortcuts} />
  </section>;
}
