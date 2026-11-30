import { AsyncError, ContentSkeleton, RefreshIndicator, SkeletonBlock } from '../components/AsyncState.tsx';
import { Modal } from '../components/Modal.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ArrowUpDown, ChevronDown, FileChartColumn, Keyboard, Layers, Link2, Plus, Search, Settings, Users, Wallet, X } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ActionMenu } from '../components/ActionMenu.tsx'
import { Drawer } from '../components/Drawer.tsx'
import { ConfirmationDialog } from '../components/ConfirmationDialog.tsx'
import { KeyboardShortcuts } from '../components/KeyboardShortcuts.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from './config/keyboardShortcuts.ts'
import type { PartyRow } from './types.ts'
import { useWorkspaceUI } from './useWorkspaceUI.ts'
import { useUIAction } from '../hooks/useUIAction.ts'
import { toast } from '../store/toastStore.ts'
import './parties.css'
import CreatePartyDialog from './parties/CreatePartyDialog.tsx'
import { PartySettingsDialog } from './parties/PartySettingsDialog.tsx'
import { CategoryDialog, CategorySelect } from './parties/PartyCategorySelect.tsx'
import { PARTY_REPORT_OPTIONS } from './reports/partyReports.ts'

export default function PartiesView({ basePath = '/app/parties', onOpenParty, onOpenReport }: { basePath?: string; onOpenParty?: (id: string) => void; onOpenReport?: (report: typeof PARTY_REPORT_OPTIONS[number]['id']) => void }) {
  const navigate = useNavigate()
  const { parties, partySummary, exportParties, createParty: saveParty, updateParty, deleteParty, partyCategories, preview, partyIntegration: live } = useWorkspaceUI()
  const action = useUIAction()
  const exportAction = useUIAction()
  const location = useLocation()
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [category, setCategory] = useState('all')
  const [categoryEditor, setCategoryEditor] = useState<{ initial: string | null }>()
  const categoryFilterRef = useRef<HTMLDivElement>(null)
  const closeCategoryEditor = () => {
    setCategoryEditor(undefined)
    requestAnimationFrame(() => categoryFilterRef.current?.querySelector('input')?.focus())
  }
  const [filter, setFilter] = useState('all')
  const [descending, setDescending] = useState(false)
  const [selected, setSelected] = useState<PartyRow | null>(null)
  const [editing, setEditing] = useState<PartyRow | null>(null)
  const [editorRequest, setEditorRequest] = useState<{ party: PartyRow; failed: boolean } | null>(null)
  const editorAttempt = useRef(0)
  const [deleting, setDeleting] = useState<PartyRow | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const creating = location.pathname.endsWith('/new')
  const firstVisit = !live && parties.length === 0
  const categories = partyCategories
  // Category names can change in nested dialogs. Never retain a removed filter.
  const activeCategory = live?.categoryName ?? (categories.includes(category) ? category : 'all')
  useEffect(() => { if (category !== activeCategory) setCategory(activeCategory) }, [category, activeCategory])
  const previewRows = useMemo(() => parties.filter((party) =>
    `${party.name} ${party.phone}`.toLowerCase().includes(query.trim().toLowerCase()) &&
    (activeCategory === 'all' || party.category === activeCategory) &&
    (filter === 'all' || party.direction === filter),
  ).sort((a, b) => a.name.localeCompare(b.name) * (descending ? -1 : 1)), [parties, query, activeCategory, filter, descending])
  const rows = live ? parties : previewRows
  const emptyBusiness = live && live.total === 0 && !live.query.search && !live.query.type && !live.query.categoryId && !live.query.balanceDirection && Number(live.query.page) === 1
  const closeEditorRequest = () => { editorAttempt.current++; setEditorRequest(null) }
  const editParty = async (party: PartyRow) => {
    if (!live) { setEditing(party); return }
    const attempt = ++editorAttempt.current
    setEditorRequest({ party, failed: false })
    try {
      const loaded = await live.loadEditor(party.id)
      if (attempt !== editorAttempt.current) return
      setEditorRequest(null)
      setEditing(loaded)
    } catch {
      if (attempt === editorAttempt.current) setEditorRequest({ party, failed: true })
    }
  }
  useEffect(() => {
    setEditorRequest(null); setEditing(null); setDeleting(null)
    return () => { editorAttempt.current++ }
  }, [live?.scope])
  const createParty = () => navigate(`${basePath}/new`)
  const openParty = (party: PartyRow) => onOpenParty ? onOpenParty(party.id) : setSelected(party)
  const unavailable = (label: string) => toast.warning(`${label} will be available in a later update.`)

  return <section className="parties-page" aria-labelledby="parties-title">
    <div className="parties-top">
      <header className="parties-header">
        <div className="parties-title"><h1 id="parties-title">Parties</h1>{live?.refreshing && <RefreshIndicator />}{preview && !live && <span>Preview</span>}</div>
        <div className="parties-header-actions">
          <button type="button" className="parties-ledger" onClick={() => unavailable('SharedLedger Portal')}><Link2 size={16} />SharedLedger Portal</button>
          <ActionMenu label="Reports" menuWidth={216} triggerClassName="parties-reports" trigger={<><FileChartColumn size={16} />Reports<ChevronDown size={16} /></>} actions={PARTY_REPORT_OPTIONS.map(({ id, label }) => ({ label, onClick: () => !live && onOpenReport ? onOpenReport(id) : unavailable(label) }))} />
          <button type="button" className="parties-icon" aria-label="Party settings" disabled={!!live && !live.canWrite} onClick={() => setSettingsOpen(true)}><Settings size={18} /></button>
          <button type="button" className="parties-icon" aria-label="Keyboard shortcuts" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(true)}><Keyboard size={18} /></button>
        </div>
      </header>
      <div className="parties-stats" aria-label="Party summary" aria-busy={live?.summaryLoading || live?.summaryRefreshing || undefined}>
        {[
          { key: 'all', label: 'All Parties', value: partySummary.count, icon: Users },
          { key: 'collect', label: 'To Collect', value: partySummary.collect, icon: ArrowDownLeft },
          { key: 'pay', label: 'To Pay', value: partySummary.pay, icon: ArrowUpRight },
        ].map(({ key, label, value, icon: Icon }) => <button key={key} type="button" className={`parties-stat parties-stat-${key}`} title={live ? 'Totals cover all active parties. Click to filter the table; totals stay unchanged.' : undefined} onClick={() => { setFilter(key); live?.setQuery({ balanceDirection: key === 'collect' ? 'collect' : key === 'pay' ? 'pay' : undefined }) }} aria-pressed={live ? (live.query.balanceDirection ?? 'all') === key : filter === key}>
          <span><Icon size={16} />{label}</span><strong>{value}</strong>
        </button>)}
      </div>
      {live?.summaryError && <AsyncError title={live.summaryError} onRetry={live.retrySummary ?? live.retry} />}
      {!firstVisit && <div className="parties-filters">
        <div className="parties-search">
          <button type="button" className="parties-icon" aria-label="Search parties" aria-expanded={searchOpen} onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchRef.current?.focus()) }}><Search size={18} /></button>
          {searchOpen && <><input ref={searchRef} aria-label="Search parties by name or mobile" placeholder="Search name or mobile" value={live?.query.search ?? query} onChange={(event) => { setQuery(event.target.value); live?.setQuery({ search: event.target.value }) }} /><button type="button" className="parties-icon" aria-label="Close search" onClick={() => { setQuery(''); live?.setQuery({search: undefined}); setSearchOpen(false) }}><X size={16} /></button></>}
        </div>
        <div className="parties-category-filter" ref={categoryFilterRef}>
          <CategorySelect hideLabel label="Filter parties by category" categories={categories}
            value={activeCategory === 'all' ? '' : activeCategory}
            onChange={(name) => { setCategory(name || 'all'); live?.filterCategory(name) }}
            onEditCategory={!live || live.canWrite ? (initial) => setCategoryEditor({ initial }) : undefined} />
        </div>
        {live && <select aria-label="Filter party type" value={live.query.type ?? ''} onChange={event=>live.setQuery({type:event.target.value === 'customer' ? 'customer' : event.target.value === 'supplier' ? 'supplier' : undefined})}><option value="">All types</option><option value="customer">Customer</option><option value="supplier">Supplier</option></select>}<div className="parties-filter-actions">
          <ActionMenu label="Bulk Action" pending={exportAction.pending} menuWidth={180} triggerClassName="parties-bulk" trigger={<><Layers size={17} />Bulk Action<ChevronDown size={15} /></>} actions={[{ label: 'Export Parties', onClick: () => { if (!live?.loading && !live?.error) void exportAction.run(() => exportParties(rows)) } }]} />
          <button type="button" className="parties-primary" disabled={!!live && (!live.canWrite || live.loading || !!live.error)} onClick={createParty}>Create Party</button>
        </div>
      </div>}
    </div>

    {firstVisit ? <div className="parties-empty">
      <div className="parties-empty-icon"><Users size={42} strokeWidth={1.5} /></div>
      <h2>Add your first party</h2>
      <p>Keep your customers and suppliers in one place.<br />Create a party to get started.</p>
      <button type="button" className="parties-primary" onClick={createParty}><Plus size={17} />Create Party</button>
    </div> : <>
      <div className="parties-table-scroll" role="region" aria-label="Parties table, scroll for more rows and columns" tabIndex={0}>
        <table className="parties-table"><caption className="sr-only">Business parties</caption>
          <thead><tr>
            <th scope="col" aria-sort={live ? live.query.sortBy === 'name' ? live.query.sortOrder === 'desc' ? 'descending' : 'ascending' : 'none' : descending ? 'descending' : 'ascending'}><button type="button" onClick={() => { setDescending(!descending); live?.setQuery({sortBy: 'name', sortOrder: live.query.sortBy === 'name' && live.query.sortOrder === 'asc' ? 'desc' : 'asc'}) }}>Party Name<ArrowUpDown size={15} /></button></th>
            {['Category', 'Mobile Number', 'Party type'].map((label) => <th scope="col" key={label}>{label}</th>)}
            <th scope="col" aria-sort={live?.query.sortBy === 'balance' ? live.query.sortOrder === 'desc' ? 'descending' : 'ascending' : 'none'}>{live ? <button type="button" title="Sort by signed balance: payables first in ascending order, receivables first in descending order." onClick={() => live.setQuery({sortBy:'balance',sortOrder:live.query.sortBy === 'balance' && live.query.sortOrder === 'asc' ? 'desc' : 'asc'})}>Balance<ArrowUpDown size={15} /></button> : 'Balance'}</th>
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody aria-busy={live?.loading || undefined}>{live?.loading ? Array.from({ length: 6 }, (_, row) => <tr key={row} aria-hidden="true">{Array.from({ length: 6 }, (_, cell) => <td key={cell}><SkeletonBlock /></td>)}</tr>) : rows.map((party) => <tr key={party.id} className={onOpenParty ? 'parties-clickable-row' : undefined} tabIndex={onOpenParty ? 0 : undefined} aria-label={onOpenParty ? `Open ${party.name}` : undefined} onClick={(event) => { if (onOpenParty && !(event.target instanceof Element && event.target.closest('button,a,input,select'))) openParty(party) }} onKeyDown={(event) => { if (onOpenParty && event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openParty(party) } }}>
            <td><button type="button" onClick={() => openParty(party)} className="parties-name">{party.name}</button></td>
            <td>{party.category || '—'}</td><td>{party.phone || '—'}</td><td>{party.type}</td>
            <td>{party.displayBalance === '—' ? <span title="Balance unavailable">—</span> : <span className={`parties-balance parties-balance-${party.direction}`}>{party.direction !== 'settled' && (party.direction === 'collect' ? <ArrowDownLeft aria-label="To collect" size={17} /> : <ArrowUpRight aria-label="To pay" size={17} />)}₹ {party.displayBalance}</span>}</td>
            <td>{(!live || live.canWrite) && <ActionMenu label={`Actions for ${party.name}`} actions={[
              ...(!party.archived ? [{ label: 'Edit', onClick: () => { void editParty(party) } }] : []),
              party.archived && live ? {label: 'Restore', onClick: () => { void action.run(() => live.restore(party.id), party) }} : { label: live ? 'Archive' : 'Delete', danger: true, onClick: () => setDeleting(party) },
            ]} />}</td>
          </tr>)}</tbody>
        </table>
        {live?.error && !live.loading && <AsyncError title={live.error} onRetry={live.retry} />}
        {!live?.loading && !live?.error && rows.length === 0 && (emptyBusiness ? <div className="parties-no-results" role="status"><Users size={26} /><h2>No parties yet</h2>{live?.canWrite && <button type="button" onClick={createParty}>Add Party</button>}</div> : <div className="parties-no-results" role="status"><Search size={26} /><h2>No matching parties</h2><p>Try a different search or filter.</p><button type="button" onClick={() => { setQuery(''); setCategory('all'); setFilter('all'); live?.setQuery({search:undefined,categoryId:undefined,type:undefined,balanceDirection:undefined}) }}>Clear filters</button></div>)}
      </div>
      <footer className={`parties-footer ${live ? 'parties-footer-live' : ''}`}>{live?.loading ? <span className="sr-only" role="status">Loading parties</span> : !live?.error && <>Showing {rows.length} of {live?.total ?? parties.length} parties</>}{live && <><button type="button" disabled={Number(live.query.page) <= 1} onClick={() => live.setQuery({page: Number(live.query.page)-1})}>Previous</button><span> Page {live.query.page} </span><button type="button" disabled={Number(live.query.page)*live.query.perPage >= live.total} onClick={() => live.setQuery({page: Number(live.query.page)+1})}>Next</button><label><input type="checkbox" checked={live.query.includeArchived === 'true'} onChange={event => live.setQuery({includeArchived: event.target.checked ? 'true' : 'false'})} />Include archived</label></>}</footer>
    </>}
    <Drawer open={selected !== null} onClose={() => setSelected(null)} title={selected?.name ?? 'Party details'}>
      {selected && <dl className="space-y-5 text-sm">{[['Mobile number', selected.phone || '—'], ['Category', selected.category || '—'], ['Party type', selected.type], ['Balance', selected.displayBalance === '—' ? '—' : `₹ ${selected.displayBalance}`], ['Balance status', selected.displayBalance === '—' ? '—' : selected.direction === 'collect' ? 'To collect' : selected.direction === 'pay' ? 'To pay' : 'Settled']].map(([label, value]) => <div key={label}><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-1 font-medium text-ink">{value}</dd></div>)}{preview && <p className="flex items-center gap-2 text-xs text-ink-muted"><Wallet className="size-4" />Preview only</p>}</dl>}
    </Drawer>
    {creating && live && !live.canWrite && <p role="status">Only the business owner can create parties.</p>}
    {categoryEditor && <CategoryDialog key={live?.scope} initial={categoryEditor.initial} onClose={closeCategoryEditor}
      onSaved={(name) => { if (!live && categoryEditor.initial === activeCategory) setCategory(name) }}
      onDeleted={() => { if (categoryEditor.initial === activeCategory) { setCategory('all'); live?.filterCategory('') } }} />}
    {creating && (!live || live.canWrite) && <CreatePartyDialog key={live?.scope} onSave={saveParty} onClose={() => { setQuery(''); setCategory('all'); setFilter('all'); navigate(basePath) }} />}
    {editorRequest && <Modal title="Edit Party" className="party-shipping-dialog" onClose={closeEditorRequest}>
      {editorRequest.failed ? <AsyncError title="Could not load party details." onRetry={() => { void editParty(editorRequest.party) }} /> : <ContentSkeleton label="Loading party editor" />}
    </Modal>}
    {editing && <CreatePartyDialog key={`${live?.scope}:${editing.id}`} initial={editing} onSave={(draft) => updateParty(editing.id, draft)} onClose={() => setEditing(null)} />}
    {deleting && <ConfirmationDialog title={live ? "Archive Party?" : "Delete Party?"} description={live ? `Archive ${deleting.name}? Parties with opening entries or transaction history cannot be archived.` : `Are you sure you want to delete ${deleting.name}?${preview ? ' This only changes the current preview.' : ''}`} pending={action.pending} confirmLabel={live ? 'Archive' : 'Yes, Delete'} onClose={() => { if (!action.pending) setDeleting(null) }} onConfirm={() => { if (!action.pending) void action.run(() => deleteParty(deleting.id), deleting).then((saved) => { if (saved) setDeleting(null) }) }} />}
    {settingsOpen && <PartySettingsDialog onClose={() => setSettingsOpen(false)} />}
    <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen((open) => !open)} enabled={!creating && !editing && !deleting && !categoryEditor && selected === null} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
