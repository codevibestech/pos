import { LocalRecordSyncStatus } from '../sync/LocalChangeIndicators.tsx';
import { Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { WorkspaceTabGroup, WorkspaceTabPanel } from "../../components/WorkspaceTabs.tsx";
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Package, Search, Warehouse } from 'lucide-react'
import { uuidv7 } from 'uuidv7'
import { MAIN_GODOWN, type Godown } from '@pos/contracts'
import { formatINR, formatQty, formatScaledInteger } from '@pos/domain'
import { AsyncError, ContentSkeleton, RefreshIndicator, TableSkeletonRows } from '../../components/AsyncState.tsx'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { StockHistoryPageControls } from './StockHistoryPageControls.tsx'
import { StockAdjustmentAction, stockAdjustmentBlockReason } from './StockAdjustmentAction.tsx'
import { GodownEditor, ItemEditor, StockEditor, type StockAction } from './InventoryEditors.tsx'
import type { InventoryIntegration, InventoryItem, InventoryRead } from './InventoryIntegration.ts'
import './inventory.css'
import '../parties/party-dialog.css'
import { FormInput } from '../../components/FormControls.tsx'

type Editor = { type: 'item'; item?: InventoryItem } | { type: 'godown'; godown?: Godown } | { type: 'stock'; item: InventoryItem; mode: StockAction }
type Confirmation = { title: string; description: string; label: string; save: () => Promise<void> }
const itemViews = ['Item Details', 'Stock Details', 'Godown'] as const
const itemViewTabs = itemViews.map((view) => ({ id: view, label: view }))
type Tab = typeof itemViews[number]

function ReadPanel<T>({ read, label, children }: { read: InventoryRead<T>; label: string; children: (data: T) => ReactNode }) {
  return <>
    {read.refreshing && <RefreshIndicator />}
    {read.error && <AsyncError title={`Could not load ${label}.`} onRetry={read.retry} />}
    {read.data !== undefined ? children(read.data) : read.pending && <ContentSkeleton label={`Loading ${label}`} cards={2} />}
  </>
}

function InventoryTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return <div className="inventory-table-wrap"><WorkspaceTable embedded header={<tr>{headings.map(heading => <th key={heading} scope="col">{heading}</th>)}</tr>}>
    {children}
  </WorkspaceTable></div>
}

export function LiveInventoryView({ inventory, showGodowns: locationsOpen, onToggleGodowns }: {
  inventory: InventoryIntegration; showGodowns: boolean; onToggleGodowns: () => void
}) {
  const { catalog, godowns, balances, history, canWrite, itemId, selectItem } = inventory
  const [search, setSearch] = useState('')
  const [lowOnly, setLowOnly] = useState(false)
  const [descending, setDescending] = useState(false)
  const tabsId = useId()
  const [tab, setTab] = useState<Tab>('Item Details')
  const [editor, setEditor] = useState<Editor>()
  const [confirm, setConfirm] = useState<Confirmation>()
  const action = useUIAction()
  const createButton = useRef<HTMLButtonElement>(null)
  const item = catalog.data?.items.find(row => row.id === itemId)
  const query = search.trim().toLowerCase()
  const rows = (catalog.data?.items ?? []).filter(row => (!lowOnly || row.lowStock) &&
    (row.name.toLowerCase().includes(query) || row.hsn?.toLowerCase().includes(query)))
  if (descending) rows.reverse()
  const activeCount = godowns.data?.filter(location => !location.archived).length ?? 0
  const locationName = (id: string) => godowns.data?.find(location => location.id === id)?.name ?? (id === MAIN_GODOWN ? 'Main Godown' : id)

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.code !== 'KeyM' ||
          event.defaultPrevented || event.repeat || document.querySelector('dialog[open]') ||
          (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('input, textarea, select')))) return
      if (!createButton.current) return
      event.preventDefault()
      createButton.current.click()
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])

  const openItem = (id: string) => { selectItem(id); setTab('Item Details') }
  const changeGodownStatus = (godown: Godown) => {
    const label = godown.archived ? 'Restore' : 'Archive'
    const input = { mutationId: uuidv7(), baseVersion: godown.version, archived: !godown.archived }
    setConfirm({ title: `${label} Godown?`, label,
      description: godown.archived ? `Restore ${godown.name} for stock operations.` : `Archive ${godown.name}. All item balances at this godown must be zero.`,
      save: () => inventory.patchGodown(godown.id, input),
    })
  }

  return <section className="inventory-page inventory-live" aria-label="Inventory">
    <WorkspaceHeader
      className="inventory-header"
      title={item?.name ?? (locationsOpen ? 'Godowns' : 'Items')}
      groupHeading
      leading={(itemId || locationsOpen) && <WorkspaceBackButton onBack={() => { if (locationsOpen) onToggleGodowns(); else selectItem(undefined) }} label="Back to items" iconSize={16} />}
      badge={catalog.refreshing && <RefreshIndicator />}
      groupActions
      actions={<>
        {!locationsOpen && !itemId && <Button type="button" onClick={onToggleGodowns}><Warehouse size={16} /> Godowns</Button>}
        {canWrite && !itemId && (locationsOpen
        ? <Button type="button" className="inventory-create" onClick={() => setEditor({ type: 'godown' })}>Create Godown</Button>
        : <Button ref={createButton} type="button" className="inventory-create" aria-keyshortcuts="Alt+M" title="Create Item (Alt+M)" onClick={() => setEditor({ type: 'item' })}>Create Item</Button>)}
        {canWrite && item && <>
          <Button type="button" onClick={() => setEditor({ type: 'item', item })}>Edit</Button>
          <Button type="button" onClick={() => setConfirm({ title: 'Delete Item?', description: `Delete ${item.name}. Every godown balance must be zero.`, label: 'Delete', save: async () => { await inventory.removeItem(item.id); selectItem(undefined) } })}>Delete</Button>
        </>}
      </>}
    />
    {locationsOpen ? <ReadPanel read={godowns} label="godowns">{locations => <InventoryTable headings={['Godown', 'Address', 'Status', 'Actions']}>
      {locations.map(location => <tr key={location.id}><td>{location.name}<LocalRecordSyncStatus entity="godown" id={location.id}/></td><td>{location.address || '—'}</td><td>{location.archived ? 'Archived' : 'Active'}</td><td>
        {canWrite && location.id !== MAIN_GODOWN && <div className="inventory-actions"><Button type="button" onClick={() => setEditor({ type: 'godown', godown: location })}>Edit</Button><Button type="button" onClick={() => changeGodownStatus(location)}>{location.archived ? 'Restore' : 'Archive'}</Button></div>}
      </td></tr>)}
    </InventoryTable>}</ReadPanel> : item ? <>
      <WorkspaceTabGroup id={tabsId} className="inventory-toolbar" label="Item views"
        options={itemViewTabs} value={tab} onChange={setTab} />
      <WorkspaceTabPanel groupId={tabsId} tab={tab} className="inventory-live-panel">
        {tab !== 'Item Details' && godowns.error && <AsyncError title="Could not load godowns." onRetry={godowns.retry} />}
        {tab === 'Item Details' && <dl className="inventory-live-values">
          {Object.entries({ HSN: item.hsn || '—', 'Primary Unit': item.unit, 'Current Stock': `${formatQty(item.stockQtyMilli)} ${item.unit}`, 'Selling Price': formatINR(item.salePricePaise), 'Purchase Price': formatINR(item.purchasePricePaise), GST: `${formatScaledInteger(item.gstRateBp, 2)}%`, Cess: `${formatScaledInteger(item.cessRateBp, 2)}%`, 'Price Basis': item.priceIsInclusive ? 'Includes tax' : 'Excludes tax', 'Low Stock Threshold': item.lowStockAtMilli === null ? '—' : formatQty(item.lowStockAtMilli) }).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
        </dl>}
        {tab !== 'Item Details' && canWrite && activeCount > 0 && <div className="inventory-toolbar">
          {(['Opening Stock', 'Adjust Stock', 'Transfer Stock'] as const).map(mode => mode === 'Adjust Stock'
            ? <StockAdjustmentAction key={mode} reason={stockAdjustmentBlockReason(item.type, item.tracking.mode)}
                onClick={() => setEditor({ type: 'stock', item, mode })} />
            : <Button type="button" key={mode} disabled={mode === 'Transfer Stock' && activeCount < 2} title={mode === 'Transfer Stock' && activeCount < 2 ? 'Create a second active godown to transfer stock' : undefined} onClick={() => setEditor({ type: 'stock', item, mode })}>{mode}</Button>)}
        </div>}
        {tab === 'Godown' && <>
          <ReadPanel read={balances} label="godown balances">{result => <InventoryTable headings={['Godown', 'Stock Quantity']}>
            {result.balances.map(row => <tr key={row.godownId}><td>{locationName(row.godownId)}</td><td>{formatQty(row.qtyMilli)} {item.unit}</td></tr>)}
            {!result.balances.length && <tr><td colSpan={2}>No stock recorded at any godown.</td></tr>}
          </InventoryTable>}</ReadPanel>
        </>}
        {tab === 'Stock Details' && <ReadPanel read={history} label="stock movements">{result => <>
          <InventoryTable headings={['Date', 'Movement', 'Godown', 'Quantity', 'Note']}>
            {result.movements.map(row => <tr key={row.id}><td>{row.date}</td><td className="capitalize">{row.reason.replaceAll('_', ' ')}</td><td>{locationName(row.godownId)}</td><td>{formatQty(row.qtyMilli)} {item.unit}</td><td>{row.note || '—'}</td></tr>)}
            {!result.movements.length && <tr><td colSpan={5}>No stock movements recorded.</td></tr>}
          </InventoryTable>
          <div className="inventory-toolbar"><StockHistoryPageControls offset={inventory.offset} nextOffset={result.nextOffset} onChange={inventory.setOffset} /></div>
        </>}</ReadPanel>}
      </WorkspaceTabPanel>
    </> : itemId ? <ReadPanel read={catalog} label="item details">{() => <AsyncError title="Item not found." />}</ReadPanel> : <>
      <WorkspaceFilterSection className="inventory-toolbar" label="Inventory filters">
        <label><Search size={16} /><FormInput aria-label="Search items" placeholder="Search name or HSN" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <Button type="button" aria-pressed={lowOnly} onClick={() => setLowOnly(value => !value)}><Package size={16} /> Low Stock{catalog.data && ` (${catalog.data.lowStockCount})`}</Button>
        <Button type="button" onClick={() => setDescending(value => !value)}>Name {descending ? 'Z–A' : 'A–Z'}</Button>
      </WorkspaceFilterSection>
      <div className="inventory-live-panel">
        {catalog.error && <AsyncError title="Could not load inventory." onRetry={catalog.retry} />}
        <InventoryTable headings={['Item Name', 'HSN', 'Stock Quantity', 'Selling Price', 'Purchase Price']}>
          {catalog.pending && <TableSkeletonRows columns={5} />}
          {rows.map(row => <tr key={row.id}><td><Button type="button" className="inventory-item-name" onClick={() => openItem(row.id)}>{row.name}</Button></td><td>{row.hsn || '—'}</td><td>{formatQty(row.stockQtyMilli)} {row.unit}</td><td>{formatINR(row.salePricePaise)}</td><td>{formatINR(row.purchasePricePaise)}</td></tr>)}
          {catalog.data && rows.length === 0 && <tr><td colSpan={5} className="inventory-empty">{search || lowOnly ? 'No matching items.' : 'No items yet.'}</td></tr>}
        </InventoryTable>
        {catalog.pending && <span role="status" className="sr-only">Loading inventory</span>}
      </div>
    </>}
    {editor?.type === 'item' && <ItemEditor inventory={inventory} item={editor.item} onClose={() => setEditor(undefined)} />}
    {editor?.type === 'godown' && <GodownEditor inventory={inventory} godown={editor.godown} onClose={() => setEditor(undefined)} />}
    {editor?.type === 'stock' && <StockEditor inventory={inventory} item={editor.item} mode={editor.mode} onClose={() => setEditor(undefined)} />}
    {confirm && <ConfirmationDialog title={confirm.title} description={confirm.description} confirmLabel={confirm.label} pending={action.pending}
      onClose={() => { if (!action.pending) setConfirm(undefined) }} onConfirm={() => { void action.run(async () => { await confirm.save(); setConfirm(undefined) }, confirm) }} />}
  </section>
}
