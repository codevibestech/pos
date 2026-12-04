import { Button } from "../../components/Button.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { useState, type ReactNode } from 'react'
import { CalendarDays, Download, Printer, Share2, ArrowDownUp } from 'lucide-react'
import { formatINR, parseScaledDecimal } from '@pos/domain'
import type { PartyRow } from '../types.ts'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { toast } from '../../store/toastStore.ts'
import { PARTY_ITEM_REPORT_COLUMNS } from '../reports/partyReports.ts'
import { FormSelect } from '../../components/FormControls.tsx'
import { WorkspaceTable } from '../../components/WorkspaceTable.tsx'

export type PartyDetailTab = 'transactions' | 'profile' | 'ledger' | 'items'
const unavailable = () => toast.warning('This action will be available in a later update.')
function Period({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="party-detail-period"><CalendarDays size={17} /><span className="sr-only">Date range</span><FormSelect value={value} onChange={(event) => onChange(event.target.value)}><option value="365">Last 365 Days</option><option value="30">Last 30 Days</option><option value="all">All Time</option></FormSelect></label>
}
export function PartyDetailTable({ headers, children, empty, sort, onSort }: { headers: readonly string[]; children?: ReactNode; empty?: string | undefined; sort?: { key: string; descending: boolean }; onSort?: (key: string) => void }) {
  const sortDirection = sort?.descending ? 'descending' : 'ascending'
  return (
    <div className="party-detail-report">
      <WorkspaceTable
        className="party-detail-table-scroll"
        label="Party report table, scroll for more rows and columns"
        header={<tr>{headers.map((header) => {
          if (!onSort || (header !== 'Date' && header !== 'Amount')) return <th scope="col" key={header}>{header}</th>
          return (
            <th scope="col" key={header} aria-sort={sort?.key === header ? sortDirection : 'none'}>
              <Button type="button" onClick={() => onSort(header)}>{header}<ArrowDownUp size={14} /></Button>
            </th>
          )
        })}</tr>}
      >
        {children}
      </WorkspaceTable>
      {empty && (
        <div className="party-detail-empty" role="status">
          <h2>{empty}</h2><p>Entries will appear here when transactions are available for this party.</p>
        </div>
      )}
    </div>
  )
}

export function PartyDetailOutputActions({ tab }: { tab: 'ledger' | 'items' }) {
  return <div className="party-report-actions"><ActionMenu label={tab === 'ledger' ? 'Download Excel' : 'Download'} triggerClassName="workspace-record-button" trigger={<><Download size={17} />{tab === 'ledger' ? 'Download Excel' : 'Download'}</>} actions={[{ label: 'Download Excel', onClick: unavailable }, { label: 'Download PDF', onClick: unavailable }]} /><Button type="button" className="workspace-record-button" onClick={unavailable}><Printer size={17} />{tab === 'ledger' ? 'Print PDF' : 'Print'}</Button>{tab === 'ledger' && <ActionMenu label="Share" triggerClassName="workspace-record-button" trigger={<><Share2 size={17} />Share</>} actions={[{ label: 'Share statement', onClick: unavailable }]} />}</div>
}

/** Report shells only. Never manufacture transaction history for a new party. */
export function PartyDetailTables({ party, tab }: { party: PartyRow; tab: Exclude<PartyDetailTab, 'profile'> }) {
  const [period, setPeriod] = useState('365')
  const [kind, setKind] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState({ key: 'Date', descending: true })
  const draft = party.details
  const opening = draft ? parseScaledDecimal(draft.openingBalance, 2) : null
  const amount = opening === null ? '—' : formatINR(opening)
  const direction = draft?.openingDirection
  return <>
    {tab === 'ledger' && <div className="party-ledger-summary">{[
      [party.direction === 'pay' ? 'Total Payable Amount' : 'Total Receivable Amount', `₹ ${party.displayBalance}`], ['Overdue Amount', '—'], ['Total Sales Amount', '—'], ['Total Received Amount', '—'],
    ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>}
    <WorkspaceFilterSection label="Party filters" className="party-detail-filters">
      <Period value={period} onChange={setPeriod} />
      {tab === 'transactions' ? <>
        <FormSelect aria-label="Transaction type" value={kind} onChange={(event) => setKind(event.target.value)}><option value="all">Select Transaction Type</option><option value="sales">Sales Invoices</option><option value="purchase">Purchase Invoices</option><option value="in">Payment In</option><option value="out">Payment Out</option><option value="return">Sales Return</option></FormSelect>
        <FormSelect aria-label="Transaction status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Select Status</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option><option value="partial">Partially Paid</option></FormSelect>
      </> : <PartyDetailOutputActions tab={tab} />}
    </WorkspaceFilterSection>
    {tab === 'transactions' && <>
      <PartyDetailTable headers={['Date', 'Transaction Type', 'Transaction Number', 'Amount', 'Status']} sort={sort} onSort={(key) => setSort((current) => ({ key, descending: current.key === key ? !current.descending : false }))} empty="No transactions yet" />
    </>}
    {tab === 'items' && <PartyDetailTable headers={PARTY_ITEM_REPORT_COLUMNS} empty="No item transactions yet" />}
    {tab === 'ledger' && <>
      <p className="party-report-note">Opening balance preview. Transaction history and overdue details are not available yet.</p>
      <PartyDetailTable headers={['Date', 'Voucher', 'Sr No', 'Payment Mode', 'Credit', 'Debit', 'Balance', 'Due Date (Overdue by)']}>
        <tr><td>—</td><td>Opening Balance</td><td>—</td><td>—</td><td>{direction === 'pay' ? amount : '—'}</td><td>{direction === 'collect' ? amount : '—'}</td><td>{amount}{opening ? ` · ${direction === 'pay' ? 'To Pay' : 'To Collect'}` : ''}</td><td>—</td></tr>
      </PartyDetailTable>
    </>}
  </>
}
