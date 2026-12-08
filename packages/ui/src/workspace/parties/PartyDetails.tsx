import { LocalRecordSyncStatus } from '../sync/LocalChangeIndicators.tsx';
import { Button, IconButton } from "../../components/Button.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceDirectoryLayout, WorkspaceDirectorySearch, WorkspaceDirectorySidebar } from '../../components/WorkspaceDirectory.tsx'
import { WorkspaceBackButton } from '../../components/WorkspaceBackButton.tsx'
import { WorkspaceTabGroup, WorkspaceTabPanel } from '../../components/WorkspaceTabs.tsx'
import { AsyncError, ContentSkeleton, RefreshIndicator } from '../../components/AsyncState.tsx';
import { useEffect, useId, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, BookOpen, CreditCard, FileChartColumn, FileText, Keyboard, UserRound, ChevronDown } from 'lucide-react'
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
import { LivePartyDetail } from './LivePartyDetail.tsx'
import '../parties.css'
import './party-details.css'
import { FormSelect } from '../../components/FormControls.tsx'

const TABS = [
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'profile', label: 'Profile', icon: UserRound },
  { id: 'ledger', label: 'Ledger (Statement)', icon: BookOpen },
  { id: 'items', label: 'Item Wise Report', icon: FileChartColumn },
] as const
const tabOptions = TABS.map(({id, label, icon: Icon}) => ({id, label, icon: <Icon size={16} />}))

type EditSection = 'basic' | 'address' | 'bank'
const CREATE_OPTIONS = ['Sales Invoice', 'Payment In', 'Quotation', 'Proforma Invoice', 'Sales Return', 'Credit Note', 'Delivery Challan'].map((label) => ({
  label, icon: CREATE_MENU.flatMap((section) => section.items).find((item) => item.label === label)?.icon ?? FileText,
}))

export default function PartyDetailsView({ basePath = '/app/parties', showHeadingRefresh = true }: {
  basePath?: string
  showHeadingRefresh?: boolean
}) {
  const { partyId } = useParams()
  const { parties, updateParty, deleteParty, preview, partyIntegration: live, partyFinancials } = useWorkspaceUI()
  const navigate = useNavigate()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [editSection, setEditSection] = useState<EditSection | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const action = useUIAction()
  useEffect(() => { setEditSection(null); setDeleting(false) }, [live?.scope,partyId])
  const id = useId()
  const party = live ? (live.selected?.id === partyId ? live.selected : undefined) : parties.find((item) => item.id === partyId)
  const visible = useMemo(() => parties.filter((item) => `${item.name} ${item.phone}`.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => a.name.localeCompare(b.name)), [parties, query])
  const tab: PartyDetailTab = TABS.find((item) => item.id === params.get('tab'))?.id ?? (live ? 'profile' : 'transactions')
  const listParams = new URLSearchParams(params)
  listParams.delete('tab')
  const listPath = basePath + (listParams.size ? `?${listParams}` : '')
  const partyPath = (value: string) => `${basePath}/${encodeURIComponent(value)}${location.search}`
  const selectTab = (value: PartyDetailTab) => { const next = new URLSearchParams(params); if (value === 'transactions' && !live) next.delete('tab'); else next.set('tab', value); setParams(next, { replace: true }) }
  const hasTabs = Boolean(party || live?.selectedLoading)
  const unavailable = () => toast.warning('This action will be available in a later update.')
  return <section className="parties-page party-detail-page" aria-label="Party details">
    <WorkspaceDirectoryLayout contentClassName="workspace-record-content" sidebar={
      <WorkspaceDirectorySidebar label="Business parties" cardRows toolbar={
        <WorkspaceDirectorySearch label="Search Party" value={live?.query.search ?? query}
          onChange={(search) => { setQuery(search); live?.setQuery({ search }) }} />
      } mobilePicker={
        <FormSelect aria-label="Select party" value={visible.some((item) => item.id === partyId) ? partyId : ''}
          onChange={(event) => { if (event.target.value) void navigate(partyPath(event.target.value)) }}>
          <option value="">Select party ({visible.length})</option>
          {visible.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </FormSelect>
      }>
        {visible.map((item) => (
          <Link className="workspace-directory-entry party-directory-entry" key={item.id} to={partyPath(item.id)}
            aria-current={partyId === item.id ? 'page' : undefined}>
            <span><strong>{item.name}</strong><small>{item.type}</small></span>
            <span className={`workspace-directory-entry-value party-detail-balance-${item.direction}`}>
              {item.displayBalance === '—' ? '—' : `₹ ${item.displayBalance}`}
              {item.direction === 'collect' && <ArrowDownLeft size={17} aria-label="To collect" />}
              {item.direction === 'pay' && <ArrowUpRight size={17} aria-label="To pay" />}
            </span>
          </Link>
        ))}
        {live?.loading && !visible.length && <ContentSkeleton label="Loading parties" />}
        {!live?.loading && !live?.error && !visible.length && <p className="workspace-directory-empty" role="status">No parties found.</p>}
      </WorkspaceDirectorySidebar>
    }>
      <WorkspaceHeader
        className="workspace-record-header"
        title={party?.name ?? 'Party Details'}
        groupHeading
        leading={<WorkspaceBackButton to={listPath} className="parties-icon" label="Back to parties" iconSize={22} />}
        badge={<>
          {party&&<LocalRecordSyncStatus entity="party" id={party.id}/>}
          {showHeadingRefresh && live?.selectedRefreshing && <RefreshIndicator />}
          {preview && !live && <span className="workspace-record-preview">Preview</span>}
        </>}
        actions={party && <div className="workspace-record-actions">
          <div className={`party-invoice-split${live?.createSalesInvoice ? " party-invoice-split-live" : ""}`}>
          {live?.createSalesInvoice && <Button type="button" className="workspace-record-button party-create-invoice" onClick={() => live.createSalesInvoice?.(party.id)}><FileText size={16} /><span>Create Sales Invoice</span></Button>}
          <ActionMenu label={live?.createSalesInvoice ? 'More create actions for party' : 'Create Sales Invoice'} triggerClassName={`workspace-record-button ${live?.createSalesInvoice ? "party-create-chevron" : "party-create-invoice"}`} menuWidth={252} menuHeight={300} menuClassName="party-create-options"
            trigger={live?.createSalesInvoice ? <ChevronDown size={17} /> : <><FileText size={16} /><span>Create Sales Invoice</span><ChevronDown size={17} /></>}
            actions={CREATE_OPTIONS.map(({ label, icon: Icon }) => ({ label, icon: <Icon size={18} />, onClick: label === 'Sales Invoice' && live?.createSalesInvoice ? () => live.createSalesInvoice?.(party.id) : unavailable }))} />
          </div>
          {(!live || live.canWrite) && <ActionMenu label={`Actions for ${party.name}`} actions={[{ label: 'Edit', onClick: () => { if (!live || live.canWrite) setEditSection('basic'); else unavailable() } }, { label: live ? 'Archive' : 'Delete', danger: true, onClick: () => { if (!live || live.canWrite) setDeleting(true); else unavailable() } }]} />}
          <IconButton type="button" className="parties-icon" aria-label="Keyboard shortcuts" onClick={() => setShortcutsOpen(true)}><Keyboard size={18} /></IconButton>
        </div>}
      />
      {hasTabs && <WorkspaceTabGroup id={id} className="workspace-record-tabs" label="Party detail views"
        options={tabOptions} value={tab} onChange={selectTab} />}
      <WorkspaceTabPanel groupId={id} tab={tab} labelled={hasTabs}
        className={`workspace-record-panel ${tab === 'profile' ? 'workspace-record-panel--profile' : ''}`}>
          {!party ? (live?.selectedLoading ? <ContentSkeleton label="Loading party details" /> : <AsyncError title={live?.selectedNotFound || !live ? "Party not found." : "Could not load party details."} onRetry={live && !live.selectedNotFound ? live.retrySelected ?? live.retry : undefined}><Link to={listPath}>Back to Parties</Link></AsyncError>) : <>
          {live?.selectedError && <AsyncError title="Could not refresh party details." onRetry={live.retrySelected ?? live.retry} />}
          {tab === 'profile' ? <PartyProfile party={party} onEdit={(section) => { if (!live || live.canWrite) setEditSection(section); else unavailable() }} />
            : partyFinancials && (tab === 'transactions' || tab === 'ledger')
              ? <LivePartyDetail key={`${partyFinancials.scope}:${party.id}`} financials={partyFinancials} partyId={party.id} tab={tab} />
              : live ? <p role="status">Financial data is not connected to this view yet.</p>
                : <PartyDetailTables key={`${party.id}-${tab}`} party={party} tab={tab} />}
          </>}
      </WorkspaceTabPanel>
    </WorkspaceDirectoryLayout>
    {party && editSection && <CreatePartyDialog key={party.id} initial={party} initialSection={editSection} onSave={(draft) => updateParty(party.id, draft)} onClose={() => setEditSection(null)} />}
    {party && deleting && <ConfirmationDialog title={live ? "Archive Party?" : "Delete Party?"} description={live ? `Archive ${party.name}? Parties with opening entries or transaction history cannot be archived.` : `Are you sure you want to delete ${party.name}?${preview ? ' This only changes the current preview.' : ''}`} pending={action.pending} confirmLabel={live ? 'Archive' : 'Yes, Delete'} onClose={() => { if (!action.pending) setDeleting(false) }} onConfirm={() => { if (!action.pending) void action.run(() => deleteParty(party.id), party).then((saved) => { if (saved) { setDeleting(false); void navigate(listPath, { replace: true }) } }) }} />}
    <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen((open) => !open)} enabled={!editSection && !deleting} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
