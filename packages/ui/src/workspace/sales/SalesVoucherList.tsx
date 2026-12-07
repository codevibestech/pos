import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, Copy, History, Keyboard, Pencil, Plus, ReceiptIndianRupee, Search, Settings, Trash2, X } from 'lucide-react';
import { formatINR, sumPaise } from '@pos/domain';
import { ActionMenu, type ActionMenuItem } from '../../components/ActionMenu.tsx';
import { Button, IconButton } from '../../components/Button.tsx';
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx';
import { PagePagination } from '../../components/Pagination.tsx';
import { WorkspaceDirectorySearch } from '../../components/WorkspaceDirectory.tsx';
import { WorkspaceFilterSection } from '../../components/WorkspaceFilters.tsx';
import { WorkspaceHeader } from '../../components/WorkspaceHeader.tsx';
import { WorkspaceTabGroup, WorkspaceTabPanel } from '../../components/WorkspaceTabs.tsx';
import { WorkspaceTable } from '../../components/WorkspaceTable.tsx';
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts';
import { QuotationDemoNotice } from '../quotations/QuotationList.tsx';
import { quotationDateLabel } from '../quotations/quotationViewModel.ts';
import { useVoucherRange, VoucherRangeControls } from './VoucherRangeControls.tsx';
import { currentDemoVoucher, type DemoVoucherRecord, type PaymentInSnapshot, type SalesReturnSnapshot } from './salesVoucherPreview.ts';
import './sales-voucher-preview.css';

export type SalesVoucherActions = {
  href: (id: string) => string;
  onDelete: (id: string) => void;
};

export function salesReturnStatus(value: SalesReturnSnapshot) {
  if (value.totals.totalPaise > 0 && value.refund.amount === value.totals.totalPaise) return 'Refunded';
  if (value.refund.amount > 0) return 'Partially Refunded';
  return 'Credited';
}
export function SalesReturnStatus({ value }: { value: SalesReturnSnapshot }) {
  const status = salesReturnStatus(value);
  return <span className="quote-status" data-status={status === 'Partially Refunded' ? 'open' : 'closed'}>{status}</span>;
}
export const settledTotal = (value: PaymentInSnapshot) => sumPaise(value.allocations.flatMap(row => [row.received, row.discount]));
const pageSize = 25;
const paymentsTab = [{ id: 'received', label: 'Payment Received', icon: <ReceiptIndianRupee size={15} /> }] as const;

export function SalesVoucherMenu({ id, number, actions, returnVoucher, linked }: {
  id: string; number: string; actions: SalesVoucherActions; returnVoucher: boolean; linked?: boolean | undefined;
}) {
  const base = actions.href(id);
  const menu: ActionMenuItem[] = [{ label: 'Edit', icon: <Pencil size={15} />, to: base + '/edit' }];
  if (returnVoucher) {
    menu.push({ label: 'Edit History', icon: <History size={15} />, to: base + '/history' },
      linked ? { label: 'Duplicate', icon: <Copy size={15} />, disabled: true, disabledReason: 'Linked returns cannot be duplicated. Create a new return to select remaining quantities.' } :
        { label: 'Duplicate', icon: <Copy size={15} />, to: base + '/duplicate' });
  }
  menu.push({ label: 'Delete', icon: <Trash2 size={15} />, danger: true, onClick: () => actions.onDelete(id) });
  return <ActionMenu label={'Actions for ' + (returnVoucher ? 'sales return ' : 'payment ') + number}
    actions={menu} menuWidth={175} menuHeight={returnVoucher ? 172 : 90} />;
}

export function SalesVoucherList({ data, today, actions, onCreate, onSettings, invoiceNumber }: {
  data: { kind: 'payment'; records: readonly DemoVoucherRecord<PaymentInSnapshot>[] } |
    { kind: 'return'; records: readonly DemoVoucherRecord<SalesReturnSnapshot>[] };
  today: string; actions: SalesVoucherActions; onCreate: () => void; onSettings: () => void; invoiceNumber: (id: string) => string;
}) {
  const returning = data.kind === 'return';
  const label = returning ? 'Sales Return' : 'Payment In';
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const [sort, setSort] = useState<{ key: 'date' | 'amount'; desc: boolean }>({ key: 'date', desc: true });
  const [page, setPage] = useState(1);
  const [shortcuts, setShortcuts] = useState(false);
  const range = useVoucherRange(today);
  const tabs = useId();
  const updateSearch = (value: string) => { setSearch(value); setPage(1); };
  const closeSearch = () => {
    setSearchOpen(false);
    updateSearch('');
    requestAnimationFrame(() => searchTrigger.current?.focus());
  };
  const query = search.trim().toLowerCase();
  const records = data.kind === 'payment'
    ? data.records.flatMap(record => record.deleted ? [] : [{ id: record.id, ...currentDemoVoucher(record) }])
    : data.records.flatMap(record => record.deleted ? [] : [{ id: record.id, ...currentDemoVoucher(record) }]).map(row => ({
      id: row.id, number: row.draft.number, party: row.draft.party, date: row.draft.date, amount: row.totals.totalPaise, invoice: invoiceNumber(row.invoiceId), linked: Boolean(row.invoiceId), value: row,
    }));
  const list = records.filter(row => range.includes(row.date) &&
    [row.number, row.party?.name, row.party?.phone, 'invoice' in row ? row.invoice : ''].some(value => value?.toLowerCase().includes(query)))
    .sort((a, b) => {
      const primary = sort.key === 'amount' && 'amount' in a && 'amount' in b ? a.amount - b.amount : a.date.localeCompare(b.date);
      return (sort.desc ? -1 : 1) * (primary || a.number.localeCompare(b.number, 'en', { numeric: true }));
    });
  const maxPage = Math.max(1, Math.ceil(list.length / pageSize));
  const current = Math.min(page, maxPage);
  const setSortKey = (key: typeof sort.key) => { setSort({ key, desc: key === sort.key ? !sort.desc : true }); setPage(1); };
  const sortHeader = (key: typeof sort.key, name: string) => <th scope="col" aria-sort={sort.key === key ? sort.desc ? 'descending' : 'ascending' : undefined}>
    <Button type="button" aria-label={'Sort by ' + name.toLowerCase()} onClick={() => setSortKey(key)}>
      {name} {sort.key === key && (sort.desc ? <ArrowDown size={13} /> : <ArrowUp size={13} />)}
    </Button>
  </th>;
  const panel = <>
    <WorkspaceFilterSection label={label + ' filters'} actions={<Button type="button" variant="primary" onClick={onCreate}><Plus size={15} />Create {label}</Button>}>
      {searchOpen ? <div className="quote-search">
        <WorkspaceDirectorySearch label={'Search ' + label} placeholder="Number or party name" value={search}
          onChange={updateSearch} inputProps={{ type: 'search', autoFocus: true, onKeyDown: event => {
            if (event.key === 'Escape') { event.preventDefault(); closeSearch(); }
          } }} />
        <IconButton type="button" variant="neutral" title="Clear and close search" aria-label="Close search"
          onClick={closeSearch}><X size={15} /></IconButton>
      </div> : <IconButton ref={searchTrigger} type="button" variant="neutral" title={'Search ' + label} aria-label={'Search ' + label}
        onClick={() => setSearchOpen(true)}><Search size={15} /></IconButton>}
      <VoucherRangeControls label={label} value={range} onChange={() => setPage(1)} />
    </WorkspaceFilterSection>
    {range.invalid && <p className="quote-error" role="alert">Choose a valid start and end date.</p>}
    <WorkspaceTable label={label + ' results'} className="quote-table-region sales-voucher-table" tableClassName="quote-table" caption={label + ' results'} header={<tr>
      {sortHeader('date', 'Date')}<th scope="col">{returning ? 'Sales Return Number' : 'Payment Number'}</th><th scope="col">Party Name</th>
      {returning ? <><th scope="col">Invoice No.</th>{sortHeader('amount', 'Amount')}<th scope="col">Status</th></>
        : <><th scope="col">Total Amount Settled</th><th scope="col">Amount Received</th><th scope="col">Payment Mode</th></>}
      <th scope="col"><span className="sr-only">Actions</span></th>
    </tr>}>
      {list.slice((current - 1) * pageSize, current * pageSize).map(row => <tr className="quote-link-row" key={row.id}>
        <td>{quotationDateLabel(row.date)}</td>
        <td><Link className="quote-row-link" to={actions.href(row.id)} aria-label={'View ' + label + ' ' + row.number}>{row.number}</Link></td>
        <td>{row.party?.name ?? '—'}</td>
        {'value' in row ? <><td>{row.invoice || '—'}</td><td className="quote-money">{formatINR(row.amount)}</td><td><SalesReturnStatus value={row.value} /></td></>
          : <><td className="quote-money">{formatINR(settledTotal(row))}</td><td className="quote-money">{formatINR(row.received)}</td><td>{row.mode}</td></>}
        <td><SalesVoucherMenu id={row.id} number={row.number} actions={actions} returnVoucher={returning} linked={'linked' in row && row.linked} /></td>
      </tr>)}
      {!list.length && <tr><td colSpan={7} className="quote-empty">{range.invalid ? 'Choose a valid date range.' : 'No ' + label.toLowerCase() + ' vouchers match these filters.'}</td></tr>}
    </WorkspaceTable>
    {maxPage > 1 && <PagePagination page={current} pageInfo={{ perPage: pageSize, totalCount: list.length }} maxPage={maxPage}
      onPageChange={setPage} status={'Page ' + current + ' of ' + maxPage} />}
  </>;
  return <section className="workspace-list-panel quote-list sales-voucher-panel">
    <WorkspaceHeader title={label} className="quote-header" actionsClassName="quote-toolbar" actions={<>
      <IconButton type="button" variant="neutral" aria-label={'Quick ' + label + ' Settings'} title="Quick Settings" onClick={onSettings}><Settings size={16} /></IconButton>
      <IconButton type="button" variant="neutral" aria-label="Keyboard shortcuts" title="Keyboard shortcuts" onClick={() => setShortcuts(true)}><Keyboard size={16} /></IconButton>
    </>} />
    <QuotationDemoNotice />
    {returning ? panel : <>
      <WorkspaceTabGroup id={tabs} label="Payment In views" value="received" options={paymentsTab} className="payment-in-tabs" />
      <WorkspaceTabPanel groupId={tabs} tab="received" className="sales-voucher-tab-panel">{panel}</WorkspaceTabPanel>
    </>}
    <KeyboardShortcuts open={shortcuts} onClose={() => setShortcuts(false)} onToggle={() => setShortcuts(value => !value)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>;
}

