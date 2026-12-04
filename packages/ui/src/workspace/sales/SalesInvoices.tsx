import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useEffect, useState, type ReactNode } from 'react'
import { CalendarDays, ChevronDown, CircleX, Copy, Download, FileChartColumn, FileMinus, History, Keyboard, Layers, Pencil, Printer, Search, Settings, Trash2, X } from 'lucide-react'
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
import { CREATE_CREDIT_NOTE_PATH, CREATE_SALES_INVOICE_PATH, SALES_INVOICE_DETAIL_PATH } from './routes.ts'
import { InvoiceLifecycleDialog, type CancelInvoice } from './InvoiceLifecycleDialog.tsx'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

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
const invoiceActions = [
  { label: 'Edit', icon: Pencil },
  { label: 'Edit History', icon: History },
  { label: 'Duplicate', icon: Copy },
  { label: 'Issue Credit Note', icon: FileMinus },
  { label: 'Cancel Invoice', icon: CircleX },
  { label: 'Delete', icon: Trash2, danger: true },
]
const dateLabel = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
const button = workspaceButton + ' bg-white hover:bg-bg'
const primary = workspaceButton + ' border-transparent bg-primary font-semibold text-white hover:bg-primary-hover'
const input = workspaceField
const previewOptions = [
  ['Show Purchase Price while adding Items', 'Add purchase price while adding items'],
  ['Show Item Image on Invoice', 'Applies to vouchers except Payment In and Payment Out'],
  ['Price History', 'Show the last five prices for the selected party and item'],
]

export function SalesInvoicesView({ data, page, onPage, range, onRange, status, onCancelInvoice, onQueryChange }: {
  onQueryChange?: ((query: Pick<TransactionsQuery, 'search' | 'status' | 'overdue' | 'sortBy' | 'sortDirection'>) => void) | undefined
  onCancelInvoice?: CancelInvoice | undefined
  data: TransactionsResponse | undefined
  page: number
  onPage: (page: number) => void
  range: DateRange
  onRange: (range: DateRange) => void
  status?: ReactNode
}) {
  const navigate = useNavigate()
  const [searchOpen, setSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [sort, setSort] = useState<'date' | 'amount'>('date')
  const [descending, setDescending] = useState(true)
  const [overdueOnly, setOverdueOnly] = useState(false)
  useEffect(() => {
    if (!onQueryChange) return
    const timer = setTimeout(() => onQueryChange({ ...(search.trim() ? { search: search.trim() } : {}),
      ...(filter !== 'all' ? { status: filter as 'paid' | 'partial' | 'unpaid' | 'cancelled' } : {}),
      ...(overdueOnly ? { overdue: 'true' as const } : {}),
      sortBy: sort === 'amount' ? 'totalPaise' : 'date', sortDirection: descending ? 'desc' : 'asc' }), 300)
    return () => clearTimeout(timer)
  }, [search, filter, sort, descending, overdueOnly, onQueryChange])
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
  const cards = onQueryChange ? [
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
      title="Sales Invoices"
      titleClassName="text-xl font-semibold text-ink"
      actionsClassName="flex items-center gap-2"
      actions={<>
        <ActionMenu label="Reports" triggerClassName={button} trigger={<><FileChartColumn size={16} /> Reports <ChevronDown size={14} /></>}
        actions={salesReports.map(({ label, path }) => ({ label, onClick: () => { void navigate(path) } }))} />
        <IconButton className={button} type="button" aria-label="Quick Invoice Settings" onClick={() => setPanel('Quick Invoice Settings')}><Settings size={16} /></IconButton>
        <IconButton className={button} type="button" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(true)}><Keyboard size={16} /></IconButton>
      </>}
    />
    <div className="mt-2 grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label={onQueryChange ? 'Invoice totals across all matching invoices' : 'Invoice totals for the current page'}>
      {cards.map(card => <Button key={card.id} type="button" aria-pressed={filter === card.id} onClick={() => { setFilter(card.id); setSelected([]) }}
        className="parties-stat cursor-pointer focus-visible:outline-2 focus-visible:outline-primary">
        <span>{card.label}</span>
        <strong>{data ? formatINR(card.amount) : '—'}</strong>
      </Button>)}
    </div>
    <WorkspaceFilterSection className="flex flex-wrap items-center gap-2" label="Sales invoice filters">
      {onQueryChange && <><label className="text-sm">Status <FormSelect className={input} value={filter} onChange={event => { setFilter(event.target.value); setSelected([]) }}><option value="all">All</option><option value="unpaid">Unpaid</option><option value="partial">Partially paid</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option></FormSelect></label><label className="text-sm"><FormInput type="checkbox" checked={overdueOnly} onChange={event => { setOverdueOnly(event.target.checked); setSelected([]) }} /> Overdue only</label></>}
      {!searchOpen ? <IconButton className={button} type="button" aria-label="Search sales invoices" aria-expanded={false} onClick={() => setSearchOpen(true)}><Search size={16} /></IconButton>
        : <div className="group relative w-full max-w-[380px]">
          <div className="flex min-h-9 items-stretch rounded-md border border-border bg-white text-sm focus-within:border-primary">
            <div className="flex min-w-0 flex-1 items-center gap-2 px-3">
              <Search size={16} className="shrink-0 text-ink-muted" aria-hidden="true" />
              <FormInput className="min-w-0 flex-1 bg-transparent outline-none" aria-label="Search by invoice number or party name"
                aria-describedby="sales-invoice-search-hint" placeholder="Search Sales Invoice" value={search}
                maxLength={120} onChange={event => { setSearch(event.target.value); setSelected([]) }}
                onKeyDown={event => { if (event.key === 'Escape') { setSearchOpen(false); setSearch(''); setSelected([]) } }} />
            </div>
            <div className="relative flex w-[36%] min-w-28 items-stretch rounded-r-md border-l border-border bg-bg">
              <FormSelect className="w-full appearance-none truncate rounded-r-md bg-transparent py-2 pl-2 pr-7 font-medium text-ink-muted focus-visible:outline-2 focus-visible:outline-primary" aria-label="Search mode" defaultValue="invoice">
                <option value="invoice">Invoice No. &amp; Party name</option><option disabled>Mobile Number</option>
              </FormSelect>
              <ChevronDown size={14} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
            </div>
          </div>
          <span id="sales-invoice-search-hint" role="tooltip" className="pointer-events-none invisible absolute left-0 top-full z-10 mt-2 w-max max-w-full rounded bg-slate-800 px-3 py-2 text-xs text-white before:absolute before:-top-1 before:left-4 before:size-2 before:rotate-45 before:bg-slate-800 group-hover:visible group-focus-within:visible">
            Search by Invoice No. &amp; Party name. Mobile Number search is unavailable.
          </span>
        </div>}
      <ActionMenu label="Invoice date range" triggerClassName={button + ' min-w-48 justify-between'} menuWidth={310} menuHeight={320}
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
        ]} />
      <div className="ml-auto flex flex-wrap gap-2">
        {selected.length > 0 ? <>
          <Button type="button" className={button + ' cursor-pointer'} aria-label={`Clear selection of ${selected.length} invoices`} onClick={() => setSelected([])}>
            {selected.length} {selected.length === 1 ? 'Invoice' : 'Invoices'} Selected <X size={15} aria-hidden="true" />
          </Button>
          <IconButton type="button" className={button + ' cursor-pointer'} aria-label="Print selected invoices" title="Print selected invoices" onClick={() => setPanel('Print Selected Invoices')}><Printer size={16} /></IconButton>
          <IconButton type="button" className={button + ' cursor-pointer'} aria-label="Download selected invoices" title="Download selected invoices" onClick={() => setPanel('Bulk Download')}><Download size={16} /></IconButton>
        </> : <ActionMenu label="Bulk Actions" triggerClassName={button} trigger={<><Layers size={16} /> Bulk Actions <ChevronDown size={14} /></>}
          actions={[{ label: 'Bulk Download', icon: <Download size={14} className="mr-2 inline" />, onClick: () => setPanel('Bulk Download') }]} />}
        <Link className={primary} to={CREATE_SALES_INVOICE_PATH}>Create Sales Invoice</Link>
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
          <th scope="col"><span className="sr-only">Select invoice</span></th>
          <th aria-sort={sort === 'date' ? descending ? 'descending' : 'ascending' : 'none'}><Button type="button" onClick={() => changeSort('date')}>Date ↕</Button></th>
          <th>Invoice Number</th><th>Party Name</th><th>Due In</th>
          <th aria-sort={sort === 'amount' ? descending ? 'descending' : 'ascending' : 'none'}><Button type="button" onClick={() => changeSort('amount')}>Amount ↕</Button></th>
          <th>Status</th><th><span className="sr-only">Actions</span></th>
        </tr>}
      >
        {status ? <tr><td colSpan={8}>{status}</td></tr> : !rows.length ? <tr><td colSpan={8} className="text-center">No sales invoices found.</td></tr> : rows.map(row => {
          const invoice = row.transaction
          const checked = selected.includes(invoice.id)
          const href = generatePath(SALES_INVOICE_DETAIL_PATH, { invoiceId: invoice.id })
          return <tr key={invoice.id} className={'cursor-pointer ' + (checked ? 'bg-primary/5' : 'hover:bg-bg')} onClick={event => {
            if (event.target instanceof Element && event.target.closest('a, button, input')) return
            void navigate(href)
          }}>
            <td><FormInput type="checkbox" aria-label={'Select invoice ' + invoice.number} checked={checked} onChange={() => setSelected(checked ? selected.filter(id => id !== invoice.id) : [...selected, invoice.id])} /></td>
            <td>{dateLabel.format(new Date(invoice.date))}</td><td><Link className="hover:underline focus-visible:underline" to={href}>{invoice.number}</Link></td><td>{invoice.partyNameSnapshot}</td>
            <td>{invoice.dueDate && row.remainingPaise > 0 ? dateLabel.format(new Date(invoice.dueDate)) : '—'}</td>
            <td>{formatINR(invoice.totals.totalPaise)}{!row.cancellation && row.remainingPaise > 0 && <small className="block text-ink-muted">({formatINR(row.remainingPaise)} unpaid)</small>}</td>
            <td><span className={'rounded-md px-2 py-1 text-xs font-medium ' + (row.status === 'paid' ? 'bg-green-50 text-green-800' : row.status === 'partial' ? 'bg-amber-50 text-amber-800' : row.status === 'unpaid' ? 'bg-red-50 text-red-700' : 'bg-bg')}>{statusLabels[row.status]}</span></td>
            <td><ActionMenu label={'Actions for invoice ' + invoice.number} menuWidth={190} menuHeight={290}
              menuClassName="[&>button]:flex [&>button]:items-center [&>button]:gap-2 [&>button]:py-3 [&>button:nth-child(n+4)]:border-t [&>button:nth-child(n+4)]:border-border"
              actions={invoiceActions.map(({ label, icon: Icon, danger }) => ({
                label, danger: danger ?? false, icon: <Icon size={16} aria-hidden="true" />,
                onClick: () => {
                  if (label === 'Edit') void navigate(generatePath(CREATE_SALES_INVOICE_PATH + '/:invoiceId', { invoiceId: invoice.id }))
                  else if (label === 'Duplicate') void navigate(generatePath(CREATE_SALES_INVOICE_PATH + '/:invoiceId', { invoiceId: invoice.id }) + '?mode=duplicate')
                  else if (label === 'Issue Credit Note') void navigate(CREATE_CREDIT_NOTE_PATH + '?' + new URLSearchParams({ convertible_id: invoice.id }))
                  else if (label === 'Cancel Invoice' || label === 'Delete') setLifecycle({
                    mode: label === 'Delete' ? 'delete' : 'cancel', id: invoice.id,
                    canCancel: !row.cancellation && !!onCancelInvoice,
                  })
                  else if (label === 'Edit History') void navigate('/app/reports/audit-voucher/' + encodeURIComponent(invoice.id), { state: { salesInvoice: true } })
                  else setPanel(label)
                },
              }))} /></td>
          </tr>
        })}
      </WorkspaceTable>
    </div>
    <footer className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
      <span>{data ? `${data.totalCount} matching invoices · ${onQueryChange ? 'totals cover all matches' : 'totals and filters apply to this page'}` : 'Sales invoices'}</span>
      <PagePagination page={page} pageInfo={data} onPageChange={changePage} status={`Page ${page}`} buttonClassName={button} />
    </footer>
    {panel === 'Quick Invoice Settings'
      ? <QuickInvoiceSettings onClose={() => setPanel('')} />
      : <Drawer compact open={!!panel} title={panel} onClose={() => setPanel('')}>
        <p className="text-sm">This action is not connected yet.</p>
      </Drawer>}
    {lifecycle && <InvoiceLifecycleDialog key={lifecycle.id + lifecycle.mode} {...lifecycle} onCancelInvoice={onCancelInvoice}
      onClose={() => setLifecycle(null)} onChooseCancel={() => setLifecycle(current => current && { ...current, mode: 'cancel' })} />}
    <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)}
      onToggle={() => setShortcutsOpen(open => !open)} enabled={!panel && !lifecycle} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}

function QuickInvoiceSettings({ onClose }: { onClose: () => void }) {
  const [numbering, setNumbering] = useState(false)
  const [prefix, setPrefix] = useState('')
  const [sequence, setSequence] = useState('')
  return <Drawer open compact title="Quick Invoice Settings" onClose={onClose} widthClass="w-full max-w-xl"
    footer={<div className="flex justify-end gap-2"><Button className={button} type="button" onClick={onClose}>Cancel</Button><Button className={primary} type="button" disabled>Save</Button></div>}>
    <div className="grid gap-3">
      <div className="rounded-lg border border-border p-3">
        <label className="flex items-center justify-between gap-3">
          <span>Invoice Prefix &amp; Sequence Number<small className="mt-1 block text-ink-muted">Add a custom prefix and sequence for invoice numbering</small></span>
          <FormInput type="checkbox" role="switch" checked={numbering} onChange={event => setNumbering(event.target.checked)} />
        </label>
        {numbering && <div className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-3 text-sm">
          <label className="grid gap-1">Prefix<FormInput className={input + ' min-w-0'} value={prefix} onChange={event => setPrefix(event.target.value)} /></label>
          <label className="grid gap-1">Sequence Number<FormInput className={input + ' min-w-0'} inputMode="numeric" value={sequence} onChange={event => setSequence(event.target.value.replace(/\D/g, ''))} /></label>
          <p className="col-span-2 text-ink-muted">Invoice Number {prefix + sequence || '—'}</p>
        </div>}
      </div>
      {previewOptions.map(([label, detail]) => <label key={label} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
        <span>{label}<small className="mt-1 block text-ink-muted">{detail}</small></span><FormInput type="checkbox" role="switch" />
      </label>)}
      <label className="flex items-center justify-between gap-3">Choose Invoice Theme<FormSelect className={input} disabled><option>Select</option></FormSelect></label>
      <p className="rounded-lg bg-bg p-3 text-sm">Quick settings preview. <Link to="/app/settings/invoice" className="font-semibold text-primary-deep">Full Invoice Settings →</Link></p>
    </div>
  </Drawer>
}
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
