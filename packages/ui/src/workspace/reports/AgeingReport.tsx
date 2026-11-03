import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { formatINR, sumPaise } from '@pos/domain'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { PartyReportHeader } from './PartyReportHeader.tsx'
import { PartyReportActions } from './PartyReportActions.tsx'
import '../parties.css'
import './party-outstanding.css'
import './ageing-report.css'

const COLUMNS = ['Party Name', 'By Tomorrow', 'Upcoming', 'T. Due', '1-15 Days', '16-30 Days', '30+ Days', 'T. Overdue', 'T. Amount'] as const

/** Show known receivables, never infer invoice due dates from opening balances. */
export default function AgeingReportView({ backTo = '/app/parties' }: { backTo?: string }) {
  const { parties, preview } = useWorkspaceUI()
  const [query, setQuery] = useState('')
  const rows = useMemo(() => parties.filter((party) => party.direction === 'collect' && (party.balancePaise ?? 0) > 0 && party.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)), [parties, query])
  const total = sumPaise(rows.map((party) => party.balancePaise ?? 0))
  return <section className="parties-page ageing-report" aria-labelledby="ageing-title">
    <PartyReportHeader title="Ageing Report" titleId="ageing-title" backTo={backTo} previewLabel={preview ? 'Preview' : undefined} actions={<PartyReportActions />} />
    <div className="ageing-toolbar"><label className="ageing-search"><Search size={17} /><span className="sr-only">Search by party name</span><input placeholder="Search by party name" value={query} onChange={(event) => setQuery(event.target.value)} /></label><p>Due-date breakdown is unavailable until invoice due dates are provided.</p></div>
    <div className="ageing-table-scroll" role="region" aria-label="Receivable ageing table, scroll for more rows and columns" tabIndex={0}>
      <table><caption className="sr-only">Receivable ageing preview. Total Amount shows saved receivables; due and overdue buckets are unavailable.</caption><thead>
        <tr className="ageing-group-row"><td /><th scope="colgroup" colSpan={3} className="ageing-not-due">Not yet due</th><th scope="colgroup" colSpan={4} className="ageing-overdue">Overdue</th><td /></tr>
        <tr>{COLUMNS.map((label, index) => <th scope="col" key={label} className={index > 0 && index < 4 ? 'ageing-not-due' : index >= 4 && index < 8 ? 'ageing-overdue' : undefined}>{label}</th>)}</tr>
      </thead><tbody>{rows.map((party) => <tr key={party.id}><th scope="row">{party.name}</th>{COLUMNS.slice(1, 8).map((label) => <td key={label} aria-label={`${label}: unavailable`}>—</td>)}<td>{formatINR(party.balancePaise ?? 0)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th>{COLUMNS.slice(1, 8).map((label) => <td key={label} aria-label={`${label}: unavailable`}>—</td>)}<td>{formatINR(total)}</td></tr></tfoot>
      </table>
      {!rows.length && <div className="ageing-empty" role="status"><h2>{query.trim() ? 'No matching receivables' : 'No receivables yet'}</h2><p>{query.trim() ? 'Try a different party name.' : 'Parties with an amount to collect will appear here.'}</p></div>}
    </div>
  </section>
}
