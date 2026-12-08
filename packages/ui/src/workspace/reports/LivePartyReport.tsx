import { Button } from "../../components/Button.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { financialReportQuerySchema, type FinancialReportQuery } from '@pos/contracts'
import { formatINR } from '@pos/domain'
import { AsyncError, LoadingSpinner } from '../../components/AsyncState.tsx'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'
import { PartyFinancialContent } from '../parties/PartyFinancialContent.tsx'
import { PartySelector } from '../parties/PartySelector.tsx'
import { usePartyFinancialQuery, type PartyFinancials } from '../parties/partyFinancials.ts'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { PartyReportActions } from './PartyReportActions.tsx'
import { PartyReportHeader } from './PartyReportHeader.tsx'

const directions = [
  { value: 'receivable', label: 'To Collect' },
  { value: 'payable', label: 'To Pay' },
] as const
const buckets = [
  { id: 'undated', label: 'No due date', group: '' },
  { id: 'due-today', label: 'Due today', group: 'ageing-not-due' },
  { id: 'upcoming', label: 'Upcoming', group: 'ageing-not-due' },
  { id: 'overdue-1-15', label: '1–15 days', group: 'ageing-overdue' },
  { id: 'overdue-16-30', label: '16–30 days', group: 'ageing-overdue' },
  { id: 'overdue-31-plus', label: '31+ days', group: 'ageing-overdue' },
] as const
type ReportProps = { financials: PartyFinancials; query: FinancialReportQuery; onPageChange: (page: number) => void }

export function LivePartyReport({ financials, report, backTo }: {
  financials: PartyFinancials
  report: 'outstanding' | 'ageing'
  backTo: string
}) {
  const { partyReportCategories: categories } = useWorkspaceUI()
  const [page, setPage] = useState(1)
  const [direction, setDirection] = useState<NonNullable<FinancialReportQuery['direction']>>('receivable')
  const [categoryId, setCategoryId] = useState('')
  const [party, setParty] = useState<{ id: string; name: string } | null>(null)
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const [date, setDate] = useState(today)
  const query = financialReportQuerySchema.safeParse({
    direction, page, asOfDate: date || today,
    ...(categoryId ? { categoryId } : {}),
    ...(party ? { partyId: party.id } : {}),
  })
  const ageing = report === 'ageing'
  const title = ageing ? 'Ageing Report' : 'Party Wise Outstanding'
  return <section className={`parties-page ${ageing ? 'ageing-report' : 'outstanding-page'}`} aria-labelledby="live-party-report-title">
    <PartyReportHeader title={title} titleId="live-party-report-title" backTo={backTo} />
    {financials.sourceNote && <p role="status" className="px-4 py-2 text-xs">{financials.sourceNote}</p>}
    <div className="outstanding-controls">
      <WorkspaceFilterSection label="Outstanding report filters" className="outstanding-toolbar">
        <div className="outstanding-category">
          <FormSelect aria-label="Filter report by category" value={categoryId} disabled={categories?.pending || categories?.error}
            onChange={event => { setCategoryId(event.target.value); setPage(1) }}>
            <option value="">All Categories</option>
            {categories?.options.map(category => <option key={category.id} value={category.id}>
              {category.name}{category.archivedAt ? ' (archived)' : ''}
            </option>)}
          </FormSelect>
        </div>
        {categories?.pending && <LoadingSpinner compact label="Loading categories" />}
        <label className="party-financial-date">As of
          <FormInput aria-label="As of date" type="date" value={date} aria-invalid={!query.success}
            onChange={event => { setDate(event.target.value); setPage(1) }} />
        </label>
        <PartySelector scope={financials.scope} loadParties={financials.listParties} selected={party}
          onChange={selected => { setParty(selected); setPage(1) }} />
        <PartyReportActions />
      </WorkspaceFilterSection>
      {categories?.error && <AsyncError title="Could not load report categories." onRetry={categories.retry} />}
      <div className="outstanding-subheader">
        <div className="outstanding-tabs" role="group" aria-label="Balance direction">
          {directions.map(({ value, label }) => <Button key={value} type="button" aria-pressed={direction === value}
            onClick={() => { setDirection(value); setPage(1) }}>{label}</Button>)}
        </div>
        <p className="outstanding-note">Posted invoices as of the selected date. Opening balances and unallocated payments are excluded from invoice outstanding.</p>
      </div>
    </div>
    {!query.success ? <p role="alert">Enter a valid report date.</p>
      : ageing ? <AgeingRows financials={financials} query={query.data} onPageChange={setPage} />
        : <OutstandingRows financials={financials} query={query.data} onPageChange={setPage} />}
  </section>
}

function ReportTotals({ summary }: { summary: {
  invoiceCount: number
  totalOutstandingPaise: number
  overduePaise: number
  unallocatedPaymentPaise: number
} }) {
  return <dl className="party-financial-totals" aria-label="Totals across all matching pages">
    <div><dt>Open invoices</dt><dd>{summary.invoiceCount}</dd></div>
    <div><dt>Outstanding</dt><dd>{formatINR(summary.totalOutstandingPaise)}</dd></div>
    <div><dt>Overdue</dt><dd>{formatINR(summary.overduePaise)}</dd></div>
    <div><dt>Unallocated payments</dt><dd>{formatINR(summary.unallocatedPaymentPaise)}</dd></div>
  </dl>
}

function OutstandingRows({ financials, query, onPageChange }: ReportProps) {
  const result = usePartyFinancialQuery(financials.scope, ['outstanding', query], () => financials.outstanding(query))
  return <PartyFinancialContent result={result} label="party outstanding" onPageChange={onPageChange}>
    {data => <>
      <ReportTotals summary={data.summary} />
      <WorkspaceTable
        className="outstanding-table-scroll party-financial-invoices"
        label="Outstanding invoices"
        header={<TableHeaderRow columns={['Party', 'Invoice', 'Invoice date', 'Due date', 'Invoice total', 'Outstanding']} />}
        afterTable={!data.invoices.length && <p className="outstanding-empty" role="status">No outstanding invoices match these filters.</p>}
      >
          {data.invoices.map(invoice => <tr key={invoice.transactionId}>
            <td>{invoice.partyName}</td>
            <td>{data.direction === 'receivable'
              ? <Link className="party-financial-link" to={financials.salesInvoicePath(invoice.transactionId)}>{invoice.number}</Link>
              : invoice.number}</td>
            <td>{invoice.date}</td><td>{invoice.dueDate ?? '—'}</td>
            <td>{formatINR(invoice.totalPaise)}</td><td>{formatINR(invoice.outstandingPaise)}</td>
          </tr>)}
      </WorkspaceTable>
    </>}
  </PartyFinancialContent>
}

function AgeingRows({ financials, query, onPageChange }: ReportProps) {
  const result = usePartyFinancialQuery(financials.scope, ['ageing', query], () => financials.ageing(query))
  return <PartyFinancialContent result={result} label="party ageing" onPageChange={onPageChange}>
    {data => <>
      <ReportTotals summary={data.summary} />
      <WorkspaceTable
        className="ageing-table-scroll"
        label="Ageing by party"
        header={<>
          <tr className="ageing-group-row"><td colSpan={2} /><th colSpan={2} scope="colgroup" className="ageing-not-due">Due today or later</th>
            <th colSpan={3} scope="colgroup" className="ageing-overdue">Overdue</th><td /></tr>
          <tr><th scope="col">Party Name</th>
            {buckets.map(bucket => <th key={bucket.id} scope="col" className={bucket.group}>{bucket.label}</th>)}
            <th scope="col">Outstanding</th></tr>
        </>}
        footer={<tr><th scope="row">Total across pages</th>
          {buckets.map(bucket => <td key={bucket.id}>{formatINR(data.summary.buckets[bucket.id])}</td>)}
          <td>{formatINR(data.summary.totalOutstandingPaise)}</td></tr>}
        afterTable={!data.parties.length && <p className="ageing-empty" role="status">No ageing entries match these filters.</p>}
      >
          {data.parties.map(party => <tr key={party.partyId}><th scope="row">{party.partyName}</th>
            {buckets.map(bucket => <td key={bucket.id}>{formatINR(party.buckets[bucket.id])}</td>)}
            <td>{formatINR(party.totalOutstandingPaise)}</td></tr>)}
      </WorkspaceTable>
    </>}
  </PartyFinancialContent>
}
