import { Button, IconButton } from "../components/Button.tsx";
import { WorkspaceFilterSection } from "../components/WorkspaceFilters.tsx";
import { WorkspaceHeader } from "../components/WorkspaceHeader.tsx";
import { AsyncError, ContentSkeleton, RefreshIndicator } from '../components/AsyncState.tsx';
import { PartiesTable } from './parties/PartiesTable.tsx'
import { Modal } from '../components/Modal.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, ChevronDown, FileChartColumn, Keyboard, Layers, Link2, Plus, Search, Settings, Users, Wallet, X } from 'lucide-react'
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
import { FormInput, FormSelect } from '../components/FormControls.tsx'

export default function PartiesView({ basePath = '/app/parties', onOpenParty, onOpenReport }: { basePath?: string; onOpenParty?: (id: string) => void; onOpenReport?: (report: typeof PARTY_REPORT_OPTIONS[number]['id']) => void }) {
  const navigate = useNavigate()
  const { parties, partySummary, exportParties, createParty: saveParty, updateParty, deleteParty, partyCategories, preview, partyIntegration: live, partyFinancials } = useWorkspaceUI()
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
      <WorkspaceHeader
        className="parties-header"
        titleId="parties-title"
        title="Parties"
        headingClassName="parties-title"
        badge={<>
          {live?.refreshing && <RefreshIndicator />}
          {preview && !live && <span>Preview</span>}
        </>}
        actionsClassName="parties-header-actions"
        actions={<>
          <Button type="button" className="parties-ledger" onClick={() => unavailable('SharedLedger Portal')}><Link2 size={16} />SharedLedger Portal</Button>
          <ActionMenu label="Reports" menuWidth={216} triggerClassName="parties-reports" trigger={<><FileChartColumn size={16} />Reports<ChevronDown size={16} /></>} actions={PARTY_REPORT_OPTIONS.map(({ id, label }) => ({ label, onClick: () => onOpenReport && (!live || (partyFinancials && id !== 'items')) ? onOpenReport(id) : unavailable(label) }))} />
          <IconButton type="button" className="parties-icon" aria-label="Party settings" disabled={!!live && !live.canWrite} onClick={() => setSettingsOpen(true)}><Settings size={18} /></IconButton>
          <IconButton type="button" className="parties-icon" aria-label="Keyboard shortcuts" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(true)}><Keyboard size={18} /></IconButton>
        </>}
      />
      <div className="parties-stats" aria-label="Party summary" aria-busy={live?.summaryLoading || live?.summaryRefreshing || undefined}>
        {[
          { key: 'all', label: 'All Parties', value: partySummary.count, icon: Users },
          { key: 'collect', label: 'To Collect', value: partySummary.collect, icon: ArrowDownLeft },
          { key: 'pay', label: 'To Pay', value: partySummary.pay, icon: ArrowUpRight },
        ].map(({ key, label, value, icon: Icon }) => <Button key={key} type="button" className={`parties-stat parties-stat-${key}`} title={live ? 'Totals cover all active parties. Click to filter the table; totals stay unchanged.' : undefined} onClick={() => { setFilter(key); live?.setQuery({ balanceDirection: key === 'collect' ? 'collect' : key === 'pay' ? 'pay' : undefined }) }} aria-pressed={live ? (live.query.balanceDirection ?? 'all') === key : filter === key}>
          <span><Icon size={16} />{label}</span><strong>{value}</strong>
        </Button>)}
      </div>
      {live?.summaryError && <AsyncError title={live.summaryError} onRetry={live.retrySummary ?? live.retry} />}
      {!firstVisit && <WorkspaceFilterSection label="Party filters" className="parties-filters">
        <div className="parties-search">
          <IconButton type="button" className="parties-icon" aria-label="Search parties" aria-expanded={searchOpen} onClick={() => { setSearchOpen(true); requestAnimationFrame(() => searchRef.current?.focus()) }}><Search size={18} /></IconButton>
          {searchOpen && <><FormInput ref={searchRef} aria-label="Search parties by name or mobile" placeholder="Search name or mobile" value={live?.query.search ?? query} onChange={(event) => { setQuery(event.target.value); live?.setQuery({ search: event.target.value }) }} /><IconButton type="button" className="parties-icon" aria-label="Close search" onClick={() => { setQuery(''); live?.setQuery({search: undefined}); setSearchOpen(false) }}><X size={16} /></IconButton></>}
        </div>
        <div className="parties-category-filter" ref={categoryFilterRef}>
          <CategorySelect hideLabel label="Filter parties by category" categories={categories}
            value={activeCategory === 'all' ? '' : activeCategory}
            onChange={(name) => { setCategory(name || 'all'); live?.filterCategory(name) }}
            onEditCategory={!live || live.canWrite ? (initial) => setCategoryEditor({ initial }) : undefined} />
        </div>
        {live && <FormSelect aria-label="Filter party type" value={live.query.type ?? ''} onChange={event=>live.setQuery({type:event.target.value === 'customer' ? 'customer' : event.target.value === 'supplier' ? 'supplier' : undefined})}><option value="">All types</option><option value="customer">Customer</option><option value="supplier">Supplier</option></FormSelect>}<div className="parties-filter-actions">
          <ActionMenu label="Bulk Action" pending={exportAction.pending} menuWidth={180} triggerClassName="parties-bulk" trigger={<><Layers size={17} />Bulk Action<ChevronDown size={15} /></>} actions={[{ label: 'Export Parties', onClick: () => { if (!live?.loading && !live?.error) void exportAction.run(() => exportParties(rows)) } }]} />
          <Button type="button" className="parties-primary" disabled={!!live && (!live.canWrite || live.loading || !!live.error)} onClick={createParty}>Create Party</Button>
        </div>
      </WorkspaceFilterSection>}
    </div>

    {firstVisit ? <div className="parties-empty">
      <div className="parties-empty-icon"><Users size={42} strokeWidth={1.5} /></div>
      <h2>Add your first party</h2>
      <p>Keep your customers and suppliers in one place.<br />Create a party to get started.</p>
      <Button type="button" className="parties-primary" onClick={createParty}><Plus size={17} />Create Party</Button>
    </div> : (
      <PartiesTable
        rows={rows}
        totalParties={parties.length}
        live={live}
        descending={descending}
        canOpenRow={!!onOpenParty}
        onToggleNameSort={() => {
          setDescending(!descending)
          live?.setQuery({ sortBy: 'name', sortOrder: live.query.sortBy === 'name' && live.query.sortOrder === 'asc' ? 'desc' : 'asc' })
        }}
        onOpen={openParty}
        onEdit={(party) => { void editParty(party) }}
        onRemove={setDeleting}
        onRestore={(party) => { if (live) void action.run(() => live.restore(party.id), party) }}
        onCreate={createParty}
        onClearFilters={() => {
          setQuery('')
          setCategory('all')
          setFilter('all')
          live?.setQuery({ search: undefined, categoryId: undefined, type: undefined, balanceDirection: undefined })
        }}
      />
    )}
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
