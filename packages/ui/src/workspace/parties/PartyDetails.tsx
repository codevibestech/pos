import { useId, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, BookOpen, CreditCard, FileChartColumn, FileText, Keyboard, Search, UserRound, ChevronDown } from 'lucide-react'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { toast } from '../../store/toastStore.ts'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import { CREATE_MENU } from '../config/navigation.ts'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import CreatePartyDialog from './CreatePartyDialog.tsx'
import { PartyProfile } from './PartyProfile.tsx'
import { PartyDetailTables, type PartyDetailTab } from './PartyDetailTables.tsx'
import '../parties.css'
import './party-details.css'

const TABS = [
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'ledger', label: 'Ledger (Statement)', icon: BookOpen },
  { id: 'items', label: 'Item Wise Report', icon: FileChartColumn },
] as const
type EditSection = 'basic' | 'address' | 'bank'
const CREATE_OPTIONS = ['Sales Invoice', 'Payment In', 'Quotation', 'Proforma Invoice', 'Sales Return', 'Credit Note', 'Delivery Challan'].map((label) => ({
  label, icon: CREATE_MENU.flatMap((section) => section.items).find((item) => item.label === label)?.icon ?? FileText,
}))

export default function PartyDetailsView({ basePath = '/app/parties' }: { basePath?: string }) {
  const { partyId } = useParams()
  const { parties, updateParty, deleteParty, preview } = useWorkspaceUI()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [editSection, setEditSection] = useState<EditSection | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const action = useUIAction()
  const id = useId()
  const party = parties.find((item) => item.id === partyId)
  const visible = useMemo(() => parties.filter((item) => `${item.name} ${item.phone}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)), [parties, query])
  const tab: PartyDetailTab = TABS.find((item) => item.id === params.get('tab'))?.id ?? 'transactions'
  const listParams = new URLSearchParams(params)
  listParams.delete('tab')
  const listPath = basePath + (listParams.size ? `?${listParams}` : '')
  const partyPath = (value: string) => `${basePath}/${encodeURIComponent(value)}${location.search}`
  const selectTab = (value: PartyDetailTab) => { const next = new URLSearchParams(params); if (value === 'transactions') next.delete('tab'); else next.set('tab', value); setParams(next, { replace: true }) }
  const unavailable = () => toast.warning('This action will be available in a later update.')
  return <section className="parties-page party-detail-page" aria-label="Party details">
    <aside className="party-detail-sidebar" aria-label="Business parties">
      <label className="party-detail-search"><Search size={17} /><span className="sr-only">Search Party</span><input placeholder="Search Party" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      <select className="party-detail-mobile-select" aria-label="Select party" value={visible.some((item) => item.id === partyId) ? partyId : ''} onChange={(event) => { if (event.target.value) void navigate(partyPath(event.target.value)) }}><option value="">Select party ({visible.length})</option>{visible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
      <div className="party-detail-list">{visible.map((item) => <Link key={item.id} to={partyPath(item.id)} aria-current={partyId === item.id ? 'page' : undefined}><span><strong>{item.name}</strong><small>{item.type}</small></span><span className={`party-detail-balance party-detail-balance-${item.direction}`}>₹ {item.displayBalance}{item.direction !== 'settled' && (item.direction === 'collect' ? <ArrowDownLeft size={17} aria-label="To collect" /> : <ArrowUpRight size={17} aria-label="To pay" />)}</span></Link>)}{!visible.length && <p className="party-detail-no-matches" role="status">No parties found.</p>}</div>
    </aside>
    <div className="party-detail-main">
      <header className="party-detail-header"><div><Link to={listPath} className="parties-icon" aria-label="Back to parties"><ArrowLeft size={22} /></Link><h1>{party?.name ?? 'Party not found'}</h1>{preview && <span className="party-detail-preview">Preview</span>}</div>
        {party && <div className="party-detail-header-actions"><ActionMenu label="Create Sales Invoice" triggerClassName="party-detail-button party-create-invoice" menuWidth={252} menuHeight={360} menuClassName="party-create-options" trigger={<><FileText size={16} /><span>Create Sales Invoice</span><ChevronDown size={17} /></>} actions={CREATE_OPTIONS.map(({ label, icon: Icon }) => ({ label, icon: <Icon size={18} />, onClick: unavailable }))} /><ActionMenu label={`Actions for ${party.name}`} actions={[{ label: 'Edit', onClick: () => setEditSection('basic') }, { label: 'Delete', danger: true, onClick: () => setDeleting(true) }]} /><button type="button" className="parties-icon" aria-label="Keyboard shortcuts" onClick={() => setShortcutsOpen(true)}><Keyboard size={18} /></button></div>}
      </header>
      {!party ? <div className="party-detail-missing"><h2>This party is not available.</h2><p>Preview parties are kept only for the current workspace session.</p><Link to={listPath}>Back to Parties</Link></div> : <>
        <div className="party-detail-tabs" role="tablist" aria-label="Party detail views">{TABS.map(({ id: value, label, icon: Icon }, index) => <button key={value} type="button" id={`${id}-${value}`} role="tab" aria-selected={tab === value} aria-controls={`${id}-panel`} tabIndex={tab === value ? 0 : -1} onClick={() => selectTab(value)} onKeyDown={(event) => {
          const next = event.key === 'ArrowRight' ? (index + 1) % TABS.length : event.key === 'ArrowLeft' ? (index + TABS.length - 1) % TABS.length : event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : null
          if (next !== null) { event.preventDefault(); const value = TABS[next]!.id; selectTab(value); document.getElementById(`${id}-${value}`)?.focus() }
        }}><Icon size={16} />{label}</button>)}</div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${tab}`} tabIndex={0} className={`party-detail-content ${tab === 'profile' ? 'party-detail-profile' : ''}`}>
          {tab === 'profile' ? <PartyProfile party={party} onEdit={setEditSection} /> : <PartyDetailTables key={`${party.id}-${tab}`} party={party} tab={tab} />}
        </div>
      </>}
    </div>
    {party && editSection && <CreatePartyDialog key={party.id} initial={party} initialSection={editSection} onSave={(draft) => updateParty(party.id, draft)} onClose={() => setEditSection(null)} />}
    {party && deleting && <ConfirmationDialog title="Delete Party?" description={`Are you sure you want to delete ${party.name}?${preview ? ' This only changes the current preview.' : ''}`} confirmLabel={action.pending ? 'Deleting…' : 'Yes, Delete'} onClose={() => { if (!action.pending) setDeleting(false) }} onConfirm={() => { if (!action.pending) void action.run(() => deleteParty(party.id), party).then((saved) => { if (saved) { setDeleting(false); void navigate(listPath, { replace: true }) } }) }} />}
    <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen((open) => !open)} enabled={!editSection && !deleting} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
