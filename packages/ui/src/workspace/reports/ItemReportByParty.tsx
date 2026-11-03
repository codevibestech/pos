import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Search } from 'lucide-react'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { PartyReportHeader } from './PartyReportHeader.tsx'
import { PARTY_ITEM_REPORT_COLUMNS } from './partyReports.ts'
import '../parties.css'
import './party-outstanding.css'
import './item-report-by-party.css'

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
    <div className="item-party-filters">
      <select aria-label="Filter item report by category" value={activeCategory} onChange={(event) => { setCategory(event.target.value); setPartyId('') }}><option value="">Select Category</option>{partyCategories.map((name) => <option key={name}>{name}</option>)}</select>
      <select aria-label="Select report party" value={activePartyId} onChange={(event) => setPartyId(event.target.value)}><option value="">Select Party</option>{available.map((party) => <option key={party.id} value={party.id}>{party.name}</option>)}</select>
      <label className="outstanding-date"><CalendarDays size={17} /><span className="sr-only">Item report date range</span><select value={period} onChange={(event) => setPeriod(event.target.value)}><option value="today">Today</option><option value="week">This Week</option><option value="month">This Month</option><option value="year">This Financial Year</option><option value="all">All Time</option></select></label>
    </div>
    <div className="item-party-table-scroll" role="region" aria-label="Item report columns, scroll horizontally for more columns" tabIndex={0}><table><caption className="sr-only">Item Report By Party</caption><thead><tr>{PARTY_ITEM_REPORT_COLUMNS.map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead><tbody /></table></div>
    <div className="item-party-empty" role="status"><div className="item-party-empty-illustration" aria-hidden="true"><Search size={76} strokeWidth={1.3} /></div><p>No transactions available for selected party</p></div>
  </section>
}
