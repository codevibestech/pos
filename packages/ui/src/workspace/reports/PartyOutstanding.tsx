import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, X } from 'lucide-react'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { PartyReportHeader } from './PartyReportHeader.tsx'
import { PartyReportActions } from './PartyReportActions.tsx'
import { LivePartyReport } from './LivePartyReport.tsx'
import '../parties.css'
import './party-outstanding.css'
import { FormSelect } from '../../components/FormControls.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'

const BALANCE_TABS = [{ id: 'all', label: 'All' }, { id: 'collect', label: 'To Collect' }, { id: 'pay', label: 'To Pay' }] as const
export default function PartyOutstandingView({ backTo = '/app/parties' }: { backTo?: string }) {
  const { partyFinancials } = useWorkspaceUI()
  return partyFinancials
    ? <LivePartyReport key={partyFinancials.scope} report="outstanding" backTo={backTo} financials={partyFinancials} />
    : <PartyOutstandingPreview backTo={backTo} />
}

function PartyOutstandingPreview({ backTo }: { backTo: string }) {
  const { parties, partyCategories, preview } = useWorkspaceUI()
  const [category, setCategory] = useState('')
  const [balance, setBalance] = useState<typeof BALANCE_TABS[number]['id']>('all')
  const activeCategory = partyCategories.includes(category) ? category : ''
  useEffect(() => { if (category !== activeCategory) setCategory(activeCategory) }, [category, activeCategory])
  const rows = useMemo(() => parties.filter((party) => (!activeCategory || party.category === activeCategory) && (balance === 'all' || party.direction === balance)).sort((a, b) => a.name.localeCompare(b.name)), [parties, activeCategory, balance])
  return <section className="parties-page outstanding-page" aria-labelledby="outstanding-title">
    <PartyReportHeader title="Party Wise Outstanding" titleId="outstanding-title" backTo={backTo} previewLabel={preview ? 'Preview · current balances' : undefined} />
    <div className="outstanding-controls">
      <WorkspaceFilterSection label="Outstanding report filters" className="outstanding-toolbar"><div className="outstanding-category"><FormSelect aria-label="Filter outstanding by category" value={activeCategory} onChange={(event) => setCategory(event.target.value)}><option value="">All Categories</option>{partyCategories.map((name) => <option key={name}>{name}</option>)}</FormSelect><IconButton type="button" aria-label="Clear category filter" onClick={() => setCategory('')}><X size={18} /></IconButton></div>
        <label className="outstanding-date"><CalendarDays size={17} /><span className="sr-only">Report date</span><FormSelect value="today" onChange={() => {}}><option value="today">Today</option><option disabled value="yesterday">Yesterday</option><option disabled value="custom">Custom Date</option></FormSelect></label>
        <PartyReportActions />
      </WorkspaceFilterSection>
      <div className="outstanding-subheader"><div className="outstanding-tabs" role="group" aria-label="Outstanding balance type">{BALANCE_TABS.map(({ id, label }) => <Button key={id} type="button" aria-pressed={balance === id} onClick={() => setBalance(id)}>{label}</Button>)}</div><p className="outstanding-note">GSTIN, Address, along with Custom Fields, can be viewed in the Excel report</p></div>
    </div>
    <WorkspaceTable
      className="outstanding-table-scroll"
      label="Party outstanding table, scroll for more rows and columns"
      caption="Party Wise Outstanding — current preview balances"
      header={<TableHeaderRow columns={['Name', 'Category', 'Contact Number', 'Closing Balance']} />}
      afterTable={!rows.length && <div className="outstanding-empty" role="status"><h2>{parties.length ? 'No parties match these filters' : 'No outstanding balances yet'}</h2><p>{parties.length ? 'Try another category or balance type.' : 'Create a party to see its balance here.'}</p>{parties.length > 0 ? <Button type="button" onClick={() => { setCategory(''); setBalance('all') }}>Clear filters</Button> : <Link to={backTo}>Back to Parties</Link>}</div>}
    >
      {rows.map((party) => (
        <tr key={party.id}>
          <td>{party.name}</td><td>{party.category || '—'}</td><td>{party.phone || '—'}</td>
          <td>{party.direction === 'settled' ? '—' : (
            <>
              <span>₹ {party.displayBalance}</span>
              <small className={`outstanding-direction-${party.direction}`}>{party.direction === 'collect' ? 'To Collect' : 'To Pay'}</small>
            </>
          )}</td>
        </tr>
      ))}
    </WorkspaceTable>
    <footer className="outstanding-footer">Showing {rows.length} of {parties.length} parties{preview && <span>Historical balances and report exports are not available in this preview.</span>}</footer>
  </section>
}
