import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { partyLedgerQuerySchema, transactionKindSchema, transactionsQuerySchema, type PartyLedgerQuery, type TransactionsQuery } from '@pos/contracts'
import { formatINR } from '@pos/domain'
import { FormSelect } from '../../components/FormControls.tsx'
import { DateRangeFilter } from '../DateRangeFilter.tsx'
import { workspaceDateRange } from '../dateRange.ts'
import { PartyDetailOutputActions, PartyDetailTable } from './PartyDetailTables.tsx'
import { PartyFinancialContent } from './PartyFinancialContent.tsx'
import { usePartyFinancialQuery, type PartyFinancials } from './partyFinancials.ts'

const kindLabels: Record<NonNullable<TransactionsQuery['kind']>, string> = {
  sale: 'Sales Invoice',
  purchase: 'Purchase Invoice',
  'sales-return': 'Sales Return',
  'purchase-return': 'Purchase Return',
  'payment-in': 'Payment In',
  'payment-out': 'Payment Out',
}
const statusLabels: Record<NonNullable<TransactionsQuery['status']>, string> = {
  unpaid: 'Unpaid', partial: 'Partially Paid', paid: 'Paid', cancelled: 'Cancelled', posted: 'Posted',
}
const ledgerLabels = new Map<string, string>([
  ...Object.entries(kindLabels),
  ['opening', 'Opening entry'],
  ['invoice-edit', 'Invoice revision'],
  ['reversal', 'Reversal'],
])
type DetailProps = { financials: PartyFinancials; partyId: string }
type Range = Pick<PartyLedgerQuery, 'startDate' | 'endDate'>
type DetailPageProps = DetailProps & { range: Range; page: number; setPage: (page: number) => void }

export function LivePartyDetail({ financials, partyId, tab }: DetailProps & { tab: 'transactions' | 'ledger' }) {
  const [period, setPeriod] = useState('Last 365 Days')
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(today)
  const [paging, setPaging] = useState({ tab, page: 1 })
  if (paging.tab !== tab) setPaging({ tab, page: 1 })
  const page = paging.tab === tab ? paging.page : 1
  const setPage = (page: number) => setPaging({ tab, page })
  const dates = workspaceDateRange(period, today, from, to)
  const range: Range = period === 'All Dates' ? {} : {
    ...(dates.from ? { startDate: dates.from } : {}),
    endDate: dates.to || today,
  }
  const valid = partyLedgerQuerySchema.safeParse(range).success
  return <>
    {financials.sourceNote && <p role="status" className="px-4 py-2 text-xs">{financials.sourceNote}</p>}
    <WorkspaceFilterSection className="party-detail-filters" label="Party date filters">
      <DateRangeFilter label="Date range" fromLabel="Start date" toLabel="End date" period={period} from={from} to={to}
        invalid={!valid}
        onPeriodChange={value => { setPeriod(value); setPage(1) }}
        onFromChange={value => { setFrom(value); setPage(1) }}
        onToChange={value => { setTo(value); setPage(1) }} />
      {tab === 'ledger' && <PartyDetailOutputActions tab="ledger" />}
    </WorkspaceFilterSection>
    {!valid ? <p role="alert">Enter a valid date range.</p> : tab === 'transactions'
      ? <PartyTransactions financials={financials} partyId={partyId} range={range} page={page} setPage={setPage} />
      : <PartyLedger financials={financials} partyId={partyId} range={range} page={page} setPage={setPage} />}
  </>
}

function PartyTransactions({ financials, partyId, range, page, setPage }: DetailPageProps) {
  const [kind, setKind] = useState<TransactionsQuery['kind']>()
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState({ key: 'Date', descending: true })
  const query = transactionsQuerySchema.parse({
    ...range, partyId, page, kind,
    ...(status === 'overdue' ? { overdue: 'true' } : { status: status || undefined }),
    sortBy: sort.key === 'Date' ? 'date' : 'totalPaise',
    sortDirection: sort.descending ? 'desc' : 'asc',
  })
  const result = usePartyFinancialQuery(financials.scope, ['transactions', query], () => financials.transactions(query))
  return <>
    <WorkspaceFilterSection className="party-detail-filters" label="Party transaction filters">
      <FormSelect aria-label="Transaction type" value={kind ?? ''} onChange={event => {
        setKind(transactionKindSchema.safeParse(event.target.value).data)
        setPage(1)
      }}>
        <option value="">All transaction types</option>
        {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </FormSelect>
      <FormSelect aria-label="Transaction status" value={status} onChange={event => { setStatus(event.target.value); setPage(1) }}>
        <option value="">All statuses</option>
        {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        <option value="overdue">Overdue</option>
      </FormSelect>
    </WorkspaceFilterSection>
    <PartyFinancialContent result={result} label="party transactions" onPageChange={setPage}>
      {data => <PartyDetailTable headers={['Date', 'Transaction Type', 'Transaction Number', 'Amount', 'Status']}
        sort={sort} onSort={key => { setSort(current => ({ key, descending: current.key === key ? !current.descending : false })); setPage(1) }}
        empty={data.transactions.length ? undefined : 'No transactions match this selection'}>
        {data.transactions.map(({ transaction, status, isOverdue }) => <tr key={transaction.id}>
          <td>{transaction.date}</td>
          <td>{kindLabels[transaction.kind]}</td>
          <td>{transaction.kind === 'sale'
            ? <Link className="party-financial-link" to={financials.salesInvoicePath(transaction.id)}>{transaction.number}</Link>
            : transaction.number}</td>
          <td>{formatINR(transaction.totals.totalPaise)}</td>
          <td>{statusLabels[status]}{isOverdue && status !== 'cancelled' ? ' · Overdue' : ''}</td>
        </tr>)}
      </PartyDetailTable>}
    </PartyFinancialContent>
  </>
}

function PartyLedger({ financials, partyId, range, page, setPage }: DetailPageProps) {
  const query = { ...range, page }
  const result = usePartyFinancialQuery(financials.scope, ['ledger', partyId, query], () => financials.ledger(partyId, query))
  return <PartyFinancialContent result={result} label="party ledger" onPageChange={setPage}>
    {data => <>
      <div className="party-ledger-summary">
        <div><span>Opening balance</span><strong>{formatINR(data.openingBalancePaise)}</strong></div>
        <div><span>Closing balance</span><strong>{formatINR(data.closingBalancePaise)}</strong></div>
      </div>
      <p className="party-report-note">Positive balances are to collect. Negative balances are to pay.</p>
      <PartyDetailTable headers={['Date', 'Entry', 'Note', 'Debit', 'Credit', 'Running Balance']}
        empty={data.entries.length ? undefined : 'No ledger entries in this period'}>
        {data.entries.map(entry => <tr key={entry.id}>
          <td>{entry.date}</td>
          <td>{entry.kind === 'sale' && entry.referenceId
            ? <Link className="party-financial-link" to={financials.salesInvoicePath(entry.referenceId)}>{ledgerLabels.get(entry.kind)}</Link>
            : ledgerLabels.get(entry.kind) ?? entry.kind}</td>
          <td>{entry.note ?? '—'}</td>
          <td>{entry.amountPaise > 0 ? formatINR(entry.amountPaise) : '—'}</td>
          <td>{entry.amountPaise < 0 ? formatINR(-entry.amountPaise) : '—'}</td>
          <td>{formatINR(entry.runningBalancePaise)}</td>
        </tr>)}
      </PartyDetailTable>
    </>}
  </PartyFinancialContent>
}
