import {LocalRecordSyncStatus} from '../sync/LocalChangeIndicators.tsx';
import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useEffect, useId, useState, type ReactNode } from 'react'
import { CalendarDays, ChevronDown, Download, FileChartColumn, Keyboard, Layers, Printer, Search, Settings, X } from 'lucide-react'
import { generatePath, Link, useNavigate } from 'react-router-dom'
import type { TransactionsQuery, TransactionsResponse } from '@pos/contracts'
import { formatINR } from '@pos/domain'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { Drawer } from '../../components/Drawer.tsx'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { PagePagination } from '../../components/Pagination.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import '../parties.css'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { CREATE_PURCHASE_INVOICE_PATH, CREATE_SALES_INVOICE_PATH, PURCHASE_INVOICE_DETAIL_PATH, SALES_INVOICE_DETAIL_PATH } from './routes.ts'
import { InvoiceLifecycleDialog, type CancelInvoice } from './InvoiceLifecycleDialog.tsx'
import { InvoiceQuickSettings } from './InvoiceQuickSettings.tsx'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

import { InvoiceActionMenu } from './InvoiceActionMenu.tsx'
import { IncompletePurchaseScans } from '../purchases/PurchaseBillCapture.tsx'
import { WorkspaceTabGroup, workspaceTabPanelAttributes } from '../../components/WorkspaceTabs.tsx'
import { DateRangeFilter } from '../DateRangeFilter.tsx'
import { workspaceDateRange } from '../dateRange.ts'

export type InvoiceListFilters = Pick<TransactionsQuery, 'search' | 'status' | 'overdue' | 'sortBy' | 'sortDirection'> & { mobile?: string }
type DateRange = { startDate: string; endDate: string }
const calendarDate = (date: Date) => date.toISOString().slice(0, 10)

function datePresets() {
  const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()) + 'T00:00:00Z')
  today.setUTCHours(0, 0, 0, 0)
  const offset = (days: number) => new Date(today.getTime() + days * 86_400_000)
  const monday = (today.getUTCDay() + 6) % 7
  const month = (offset: number, day: number) => new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + offset, day))
  const preset = (label: string, start: Date, end: Date) => ({ label, startDate: calendarDate(start), endDate: calendarDate(end) })
  return [
    preset('Today', today, today),
    preset('Yesterday', offset(-1), offset(-1)),
    preset('This Week', offset(-monday), offset(6 - monday)),
    preset('Last Week', offset(-monday - 7), offset(-monday - 1)),
    preset('Last 7 Days', offset(-6), today),
    preset('This Month', month(0, 1), month(1, 0)),
    preset('Previous Month', month(-1, 1), month(0, 0)),
    preset('Last 365 Days', offset(-364), today),
  ]
}
export const statusLabels = { paid: 'Paid', partial: 'Partially Paid', unpaid: 'Unpaid', cancelled: 'Cancelled', posted: 'Posted' }
const salesReports = [
  { label: 'Sales Summary', path: '/app/reports/staff-sales-summary' },
  { label: 'GSTR-1 (Sales)', path: '/app/reports/gstr1' },
  { label: 'DayBook', path: '/app/reports/show?report_type=daybook&source=reports_button' },
  { label: 'Bill Wise Profit', path: '/app/reports/show?report_type=bill%20wise%20profit&source=reports_button' },
]
const purchaseReports = [
  { label: 'GSTR-2 (Purchase)', path: '/app/reports/gstr2' },
  { label: 'DayBook', path: '/app/reports/show?report_type=daybook&source=reports_button' },
]
const purchaseTabs = [{ id: 'invoices', label: 'All Invoices' }, { id: 'scans', label: 'Incomplete Scans' }] as const
const tabClass = 'min-h-8 rounded-md px-3 text-sm text-ink-muted hover:bg-white aria-selected:bg-white aria-selected:font-semibold aria-selected:text-primary-deep'
const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })

function purchaseDueLabel(dueDate: string, today: string) {
  const days = (Date.parse(dueDate) - Date.parse(today)) / 86_400_000
  if (days === 0) return 'Due today'
  const duration = Math.abs(days) + (Math.abs(days) === 1 ? ' day' : ' days')
  return days < 0 ? 'Overdue by ' + duration : 'Due in ' + duration
}
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
const button = workspaceButton + ' bg-white hover:bg-bg'
const primary = workspaceButton + ' border-transparent bg-primary font-semibold text-white hover:bg-primary-hover'
const input = workspaceField

export function SalesInvoicesView({ kind = 'sale', data, totals, page, onPage, range, onRange, status, onCancelInvoice, onQueryChange, initialFilters, initialPeriod }: {
  onQueryChange?: ((query: InvoiceListFilters) => void) | undefined
  onCancelInvoice?: CancelInvoice | undefined
  kind?: 'sale' | 'purchase'
  totals?: TransactionsResponse['summary'] | undefined
  data: TransactionsResponse | undefined
  page: number
  onPage: (page: number) => void
  range: DateRange
  onRange: (range: DateRange, preset?: string) => void
  initialFilters?: InvoiceListFilters | undefined
  initialPeriod?: string | undefined
  status?: ReactNode
}) {
  const navigate = useNavigate()
  const purchase = kind === 'purchase'
  const label = purchase ? 'Purchase Invoices' : 'Sales Invoices'
  const createPath = purchase ? CREATE_PURCHASE_INVOICE_PATH : CREATE_SALES_INVOICE_PATH
  const detailPath = purchase ? PURCHASE_INVOICE_DETAIL_PATH : SALES_INVOICE_DETAIL_PATH
  const today = indiaDate.format(new Date())
  const tabId = useId()
  const [tab, setTab] = useState<(typeof purchaseTabs)[number]['id']>('invoices')
  const [period, setPeriod] = useState(initialPeriod ?? 'Last 365 Days')
  const [custom, setCustom] = useState(range)
  const [mobile, setMobile] = useState(Boolean(initialFilters?.mobile))
  const columnCount = purchase ? 7 : 8
  const [searchOpen, setSearchOpen] = useState(Boolean(initialFilters?.search || initialFilters?.mobile))
  const [search, setSearch] = useState(initialFilters?.mobile ?? initialFilters?.search ?? '')
  const [filter, setFilter] = useState<string>(initialFilters?.status ?? 'all')
  const [sort, setSort] = useState<'date' | 'amount'>(initialFilters?.sortBy === 'totalPaise' ? 'amount' : 'date')
  const [descending, setDescending] = useState(initialFilters?.sortDirection !== 'asc')
  const [overdueOnly, setOverdueOnly] = useState(false)
  useEffect(() => {
    if (!onQueryChange) return
    const timer = setTimeout(() => onQueryChange({ ...(search.trim() ? mobile ? { mobile: search.trim() } : { search: search.trim() } : {}),
      ...(filter !== 'all' ? { status: filter as 'paid' | 'partial' | 'unpaid' | 'cancelled' } : {}),
      ...(overdueOnly ? { overdue: 'true' as const } : {}),
      sortBy: sort === 'amount' ? 'totalPaise' : 'date', sortDirection: descending ? 'desc' : 'asc' }), 300)
    return () => clearTimeout(timer)
  }, [search, mobile, filter, sort, descending, overdueOnly, onQueryChange])
  const [panel, setPanel] = useState('')
  const [lifecycle, setLifecycle] = useState<{ mode: 'cancel' | 'delete'; id: string; canCancel: boolean } | null>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [rangeOpen, setRangeOpen] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const presets = datePresets()
  const activePreset = presets.find(option => option.startDate === range.startDate && option.endDate === range.endDate)
  const invoices = data?.transactions ?? []
  const matching = onQueryChange ? invoices : invoices.filter(({ transaction, status }) =>
    (filter === 'all' || filter === status || (filter === 'unpaid' && status === 'partial')) &&
    [transaction.number, transaction.partyNameSnapshot].some(value => value.toLowerCase().includes(search.trim().toLowerCase())))
  const rows = onQueryChange ? matching : [...matching].sort((left, right) => (descending ? -1 : 1) * (sort === 'date'
    ? left.transaction.date.localeCompare(right.transaction.date)
    : left.transaction.totals.totalPaise - right.transaction.totals.totalPaise))
  const cards = purchase ? [
    { id: 'all', label: 'Total Purchases', amount: totals?.totalPaise },
    { id: 'paid', label: 'Paid', amount: totals?.settledPaise },
    { id: 'unpaid', label: 'Unpaid', amount: totals?.remainingPaise },
  ] : onQueryChange ? [
    { id: 'all', label: 'Total Sales', amount: data?.summary.totalPaise ?? 0 },
    { id: 'paid', label: 'Settled (payments + returns)', amount: data?.summary.settledPaise ?? 0 },
    { id: 'unpaid', label: 'Unpaid', amount: data?.summary.remainingPaise ?? 0 },
    { id: 'cancelled', label: 'Cancelled', amount: data?.summary.cancelledTotalPaise ?? 0 },
  ] : [
    { id: 'all', label: 'Total Sales', amount: invoices.reduce((sum, row) => sum + (row.cancellation ? 0 : row.transaction.totals.totalPaise), 0) },
    { id: 'paid', label: 'Paid', amount: invoices.reduce((sum, row) => sum + (row.cancellation ? 0 : row.settledPaise), 0) },
    { id: 'unpaid', label: 'Unpaid', amount: invoices.reduce((sum, row) => sum + (row.cancellation ? 0 : row.remainingPaise), 0) },
    { id: 'cancelled', label: 'Cancelled', amount: invoices.reduce((sum, row) => sum + (row.cancellation ? row.transaction.totals.totalPaise : 0), 0) },
  ]
  const changeSort = (column: typeof sort) => {
    setDescending(sort === column ? !descending : true)
    setSort(column)
  }
  const changePage = (next: number) => { setSelected([]); onPage(next) }

  return <section className="workspace-list-panel sales-invoices-page gap-3 p-4" aria-labelledby="sales-invoices-title">
    <WorkspaceHeader
      className="flex flex-wrap items-center justify-between gap-3"
      titleId="sales-invoices-title"
      title={label}
      titleClassName="text-xl font-semibold text-ink"
      actionsClassName="flex items-center gap-2"
      actions={<>
        {purchase && <WorkspaceTabGroup id={tabId} label="Purchase invoice views" value={tab} onChange={setTab} className="flex rounded-lg bg-bg p-0.5"
          options={purchaseTabs.map(option => ({ ...option, className: tabClass }))} />}
        <ActionMenu label="Reports" triggerClassName={button} trigger={<><FileChartColumn size={16} /> Reports <ChevronDown size={14} /></>}
        actions={(purchase ? purchaseReports : salesReports).map(({ label, path }) => ({ label, onClick: () => { void navigate(path) } }))} />
        <IconButton className={button} type="button" aria-label="Quick Invoice Settings" aria-haspopup="dialog" onClick={() => setPanel('Quick Invoice Settings')}><Settings size={16} /></IconButton>
        <IconButton className={button} type="button" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(true)}><Keyboard size={16} /></IconButton>
      </>}
    />
    {purchase && tab === 'scans' ? <div {...workspaceTabPanelAttributes(tabId, tab)} className="min-h-0 flex-1 overflow-auto"><IncompletePurchaseScans /></div> :
    <div {...(purchase ? workspaceTabPanelAttributes(tabId, tab) : {})} className="flex min-h-0 flex-1 flex-col gap-3">
    <div className={'grid grid-cols-2 gap-3 ' + (purchase ? 'sm:grid-cols-3' : 'mt-2 lg:grid-cols-4')} aria-label={onQueryChange ? 'Invoice totals across all matching invoices' : 'Invoice totals for the current page'}>
      {cards.map(card => <Button key={card.id} type="button" aria-pressed={filter === card.id} onClick={() => { setFilter(card.id); setSelected([]) }}
        title={purchase && card.id === 'paid' ? 'Includes payments and linked returns' : undefined} className="parties-stat cursor-pointer focus-visible:outline-2 focus-visible:outline-primary">
        <span>{card.label}</span>
        <strong>{card.amount !== undefined && (purchase || data) ? formatINR(card.amount) : '—'}</strong>
      </Button>)}
    </div>
    <WorkspaceFilterSection className="flex flex-wrap items-center gap-2" label={label + ' filters'}>
      {onQueryChange && !purchase && <><label className="text-sm">Status <FormSelect className={input} value={filter} onChange={event => { setFilter(event.target.value); setSelected([]) }}><option value="all">All</option><option value="unpaid">Unpaid</option><option value="partial">Partially paid</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option></FormSelect></label><label className="text-sm"><FormInput type="checkbox" checked={overdueOnly} onChange={event => { setOverdueOnly(event.target.checked); setSelected([]) }} /> Overdue only</label></>}
      {!searchOpen ? <IconButton className={button} type="button" aria-label={'Search ' + label.toLowerCase()} aria-expanded={false} onClick={() => setSearchOpen(true)}><Search size={16} /></IconButton>
        : <div className="group relative w-full max-w-[380px]">
          <div className="flex min-h-9 items-stretch rounded-md border border-border bg-white text-sm focus-within:border-primary">
            <div className="flex min-w-0 flex-1 items-center gap-2 px-3">
              <Search size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <FormInput className="min-w-0 flex-1 bg-transparent outline-none" autoFocus aria-label={mobile ? 'Search by mobile number' : 'Search by invoice number or party name'}
                aria-describedby="sales-invoice-search-hint" placeholder={mobile ? 'Mobile Number' : 'Search ' + (purchase ? 'Purchase' : 'Sales') + ' Invoice'} inputMode={mobile ? 'tel' : undefined} value={search}
                maxLength={120} onChange={event => { setSearch(event.target.value); setSelected([]) }}
                onKeyDown={event => { if (event.key === 'Escape') { setSearchOpen(false); setSearch(''); setSelected([]) } }} />
              {purchase && search && <IconButton type="button" title="Clear search" aria-label="Clear purchase invoice search" onClick={() => setSearch('')}><X size={14} /></IconButton>}
            </div>
            <div className="relative flex w-[36%] min-w-28 items-stretch rounded-r-md border-l border-border bg-bg">
              <FormSelect className="w-full appearance-none truncate rounded-r-md bg-transparent py-2 pl-2 pr-7 font-medium text-ink-muted focus-visible:outline-2 focus-visible:outline-primary" aria-label="Search mode" value={mobile ? 'mobile' : 'invoice'} onChange={event => { setMobile(event.target.value === 'mobile'); setSearch('') }}>
                <option value="invoice">Invoice No. &amp; Party name</option><option value="mobile" disabled={!purchase}>Mobile Number</option>
              </FormSelect>
              <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            </div>
          </div>
          <span id="sales-invoice-search-hint" role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-10 mt-2 w-max max-w-full rounded bg-slate-800 px-3 py-2 text-xs text-white before:absolute before:-top-1 before:left-4 before:size-2 before:rotate-45 before:bg-slate-800 group-hover:visible group-focus-within:visible">
            {purchase ? 'Search by invoice number, party name or mobile number.' : 'Search by invoice number or party name.'}
          </span>
        </div>}
      {purchase ? <DateRangeFilter label="Invoice date range" fromLabel="From date" toLabel="To date"
        period={period} from={custom.startDate} to={custom.endDate} allowAllDates={false} constrainDates maxDate={today}
        onPeriodChange={value => {
          setPeriod(value)
          if (value === 'Custom') { setCustom(range); return }
          const next = workspaceDateRange(value, today, '', '')
          onRange({ startDate: next.from, endDate: next.to }, value)
        }}
        onFromChange={startDate => setCustom(current => ({ ...current, startDate }))}
        onToChange={endDate => setCustom(current => ({ ...current, endDate }))} />
        : <ActionMenu label="Invoice date range" triggerClassName={button + ' min-w-48 justify-between'} menuWidth={310} menuHeight={320}
        trigger={<><CalendarDays size={16} /> {activePreset?.label ?? (dateLabel.format(new Date(range.startDate)) + ' – ' + dateLabel.format(new Date(range.endDate)))} <ChevronDown size={14} /></>}
        actions={[
          ...presets.map(({ label, startDate, endDate }) => ({
            label,
            onClick: () => {
              setSelected([])
              setRangeOpen(false)
              onRange({ startDate, endDate })
            },
          })),
          { label: 'Custom range', onClick: () => setRangeOpen(true) },
        ]} />}
      {purchase && period === 'Custom' && <Button type="button" variant="neutral" disabled={!custom.startDate || !custom.endDate || custom.startDate > custom.endDate || custom.endDate > today} onClick={() => onRange(custom, 'Custom')}>Apply</Button>}
      <div className="ml-auto flex flex-wrap gap-2">
        {!purchase && (selected.length > 0 ? <>
          <Button type="button" className={button + ' cursor-pointer'} aria-label={`Clear selection of ${selected.length} invoices`} onClick={() => setSelected([])}>
            {selected.length} {selected.length === 1 ? 'Invoice' : 'Invoices'} Selected <X size={15} aria-hidden="true" />
          </Button>
          <IconButton type="button" className={button + ' cursor-pointer'} aria-label="Print selected invoices" title="Print selected invoices" onClick={() => setPanel('Print Selected Invoices')}><Printer size={16} /></IconButton>
          <IconButton type="button" className={button + ' cursor-pointer'} aria-label="Download selected invoices" title="Download selected invoices" onClick={() => setPanel('Bulk Download')}><Download size={16} /></IconButton>
        </> : <ActionMenu label="Bulk Actions" triggerClassName={button} trigger={<><Layers size={16} /> Bulk Actions <ChevronDown size={14} /></>}
          actions={[{ label: 'Bulk Download', icon: <Download size={14} className="mr-2 inline" />, onClick: () => setPanel('Bulk Download') }]} />)}
        <Link className={primary} to={createPath}>Create {purchase ? 'Purchase' : 'Sales'} Invoice</Link>
      </div>
    </WorkspaceFilterSection>
    {rangeOpen && <WorkspaceForm noValidate={false} className="flex flex-wrap items-end gap-2" key={range.startDate + range.endDate} onSubmit={event => {
      const values = new FormData(event.currentTarget)
      const startDate = String(values.get('startDate'))
      const endDate = String(values.get('endDate'))
      if (startDate > endDate) {
        const endInput = event.currentTarget.elements.namedItem('endDate') as HTMLInputElement
        endInput.setCustomValidity('End date must be on or after start date.')
        endInput.reportValidity()
        return
      }
      setSelected([])
      onRange({ startDate, endDate })
      setRangeOpen(false)
    }}>
      <label className="grid gap-1 text-sm">From<FormInput className={input} name="startDate" type="date" required defaultValue={range.startDate} onInput={event => {
        const endInput = event.currentTarget.form?.elements.namedItem('endDate')
        if (endInput instanceof HTMLInputElement) endInput.setCustomValidity('')
      }} /></label>
      <label className="grid gap-1 text-sm">To<FormInput className={input} name="endDate" type="date" required defaultValue={range.endDate} onInput={event => event.currentTarget.setCustomValidity('')} /></label>
      <Button className={button} type="submit">Apply</Button>
    </WorkspaceForm>}
    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border">
      <WorkspaceTable
        embedded
        tableClassName="w-full min-w-[740px] border-collapse text-left [&_td]:border-t [&_td]:border-border-strong [&_td]:px-3 [&_td]:py-3 [&_th]:px-3 [&_th]:py-2.5"
        headClassName="sticky top-0 z-[1] bg-surface-sunken"
        header={<tr>
          {!purchase && <th scope="col"><span className="sr-only">Select invoice</span></th>}
          <th aria-sort={sort === 'date' ? descending ? 'descending' : 'ascending' : 'none'}><Button type="button" onClick={() => changeSort('date')}>Date ↕</Button></th>
          <th>{purchase ? 'Purchase Invoice Number' : 'Invoice Number'}</th><th>Party Name</th><th>Due In</th>
          {purchase ? <th>Amount</th> : <th aria-sort={sort === 'amount' ? descending ? 'descending' : 'ascending' : 'none'}><Button type="button" onClick={() => changeSort('amount')}>Amount ↕</Button></th>}
          <th>Status</th><th><span className="sr-only">Actions</span></th>
        </tr>}
      >
        {status ? <tr><td colSpan={columnCount}>{status}</td></tr> : !rows.length ? <tr><td colSpan={columnCount} className="text-center">No {label.toLowerCase()} found.</td></tr> : rows.map(row => {
          const invoice = row.transaction
          const checked = selected.includes(invoice.id)
          const href = generatePath(detailPath, { invoiceId: invoice.id })
          return <tr key={invoice.id} className={'cursor-pointer ' + (checked ? 'bg-primary/5' : 'hover:bg-bg')} onClick={event => {
            if (event.target instanceof Element && event.target.closest('a, button, input')) return
            void navigate(href)
          }}>
            {!purchase && <td><FormInput type="checkbox" aria-label={'Select invoice ' + invoice.number} checked={checked} onChange={() => setSelected(checked ? selected.filter(id => id !== invoice.id) : [...selected, invoice.id])} /></td>}
            <td>{dateLabel.format(new Date(invoice.date))}</td><td><Link className="hover:underline focus-visible:underline" to={href}>{invoice.number}</Link><LocalRecordSyncStatus entity="transaction" id={invoice.id}/></td><td>{invoice.partyNameSnapshot}</td>
            <td className={purchase && invoice.dueDate && invoice.dueDate < today && row.remainingPaise > 0 ? 'text-danger' : undefined}>{invoice.dueDate && row.remainingPaise > 0 ? purchase ? purchaseDueLabel(invoice.dueDate, today) : dateLabel.format(new Date(invoice.dueDate)) : '—'}</td>
            <td>{formatINR(invoice.totals.totalPaise)}{!row.cancellation && row.remainingPaise > 0 && <small className="block text-ink-muted">({formatINR(row.remainingPaise)} unpaid)</small>}</td>
            <td><span className={'rounded-md px-2 py-1 text-xs font-medium ' + (row.status === 'paid' ? 'bg-green-50 text-green-800' : row.status === 'partial' ? 'bg-amber-50 text-amber-800' : row.status === 'unpaid' ? 'bg-red-50 text-red-700' : 'bg-bg')}>{statusLabels[row.status]}</span></td>
            <td><InvoiceActionMenu id={invoice.id} number={invoice.number} purchase={purchase} cancelled={!!row.cancellation} allowReturn={!!onCancelInvoice}
              onLifecycle={mode => setLifecycle({ mode, id: invoice.id, canCancel: !row.cancellation && !!onCancelInvoice })} /></td>
          </tr>
        })}
      </WorkspaceTable>
    </div>
    <footer className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
      <span>{data ? `${data.totalCount} matching invoices · ${onQueryChange ? 'totals cover all matches' : 'totals and filters apply to this page'}` : label}</span>
      <PagePagination page={page} pageInfo={data} onPageChange={changePage} status={`Page ${page}`} buttonClassName={button} />
    </footer>
    </div>}
    {panel === 'Quick Invoice Settings'
      ? <InvoiceQuickSettings documentName={purchase ? 'Purchase Invoice' : 'Invoice'} showPurchasePrice={purchase && !!onCancelInvoice} onClose={() => setPanel('')} />
      : <Drawer compact open={!!panel} title={panel} onClose={() => setPanel('')}>
        <p className="text-sm">This action is not connected yet.</p>
      </Drawer>}
    {lifecycle && <InvoiceLifecycleDialog key={lifecycle.id + lifecycle.mode} {...lifecycle} documentName={purchase ? 'purchase invoice' : 'sales invoice'} onCancelInvoice={onCancelInvoice}
      onClose={() => setLifecycle(null)} onChooseCancel={() => setLifecycle(current => current && { ...current, mode: 'cancel' })} />}
    <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)}
      onToggle={() => setShortcutsOpen(open => !open)} enabled={!panel && !lifecycle} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}

import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
