import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Search } from 'lucide-react'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { PartyReportHeader } from './PartyReportHeader.tsx'
import { PARTY_ITEM_REPORT_COLUMNS } from './partyReports.ts'
import '../parties.css'
import './party-outstanding.css'
import './item-report-by-party.css'
import { FormSelect } from '../../components/FormControls.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'

/** Item transactions are not connected. A saved party alone creates no sales. */
export default function ItemReportByPartyView({ backTo = '/app/parties' }: { backTo?: string }) {
  const { parties, partyCategories, preview } = useWorkspaceUI()
  const [category, setCategory] = useState('')
  const [partyId, setPartyId] = useState('')
  const [period, setPeriod] = useState('week')
  const activeCategory = partyCategories.includes(category) ? category : ''
  const available = useMemo(() => parties.filter((party) => !activeCategory || party.category === activeCategory).sort((a, b) => a.name.localeCompare(b.name)), [parties, activeCategory])
  const activePartyId = available.some((party) => party.id === partyId) ? partyId : ''
  useEffect(() => { if (category !== activeCategory) setCategory(activeCategory) }, [category, activeCategory])
  useEffect(() => { if (partyId !== activePartyId) setPartyId(activePartyId) }, [partyId, activePartyId])
  return <section className="parties-page item-party-report" aria-labelledby="item-party-title">
    <PartyReportHeader title="Item Report By Party" titleId="item-party-title" backTo={backTo} previewLabel={preview ? 'Preview' : undefined} />
    <WorkspaceFilterSection label="Item report filters" className="item-party-filters">
      <FormSelect aria-label="Filter item report by category" value={activeCategory} onChange={(event) => { setCategory(event.target.value); setPartyId('') }}><option value="">Select Category</option>{partyCategories.map((name) => <option key={name}>{name}</option>)}</FormSelect>
      <FormSelect aria-label="Select report party" value={activePartyId} onChange={(event) => setPartyId(event.target.value)}><option value="">Select Party</option>{available.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}</FormSelect>
      <label className="outstanding-date"><CalendarDays size={17} /><span className="sr-only">Item report date range</span><FormSelect value={period} onChange={(event) => setPeriod(event.target.value)}><option value="today">Today</option><option value="week">This Week</option><option value="month">This Month</option><option value="year">This Financial Year</option><option value="all">All Time</option></FormSelect></label>
    </WorkspaceFilterSection>
    <WorkspaceTable className="item-party-table-scroll" label="Item report columns, scroll horizontally for more columns"
      caption="Item Report By Party" header={<TableHeaderRow columns={PARTY_ITEM_REPORT_COLUMNS} />} />
    <div className="item-party-empty" role="status"><div className="item-party-empty-illustration" aria-hidden="true"><Search size={76} strokeWidth={1.3} /></div><p>No transactions available for selected party</p></div>
  </section>
}
