import { useId, useState } from 'react'
import { ArrowLeft, Barcode, Boxes, ClipboardList, Package, Search, SquarePen, Trash2, Warehouse } from 'lucide-react'
import { formatINR, formatQty, formatScaledInteger } from '@pos/domain'
import { AsyncError, ContentSkeleton, RefreshIndicator } from '../../components/AsyncState.tsx'
import type { InventoryIntegration } from './InventoryIntegration.ts'
import type { StockAction } from './InventoryEditors.tsx'
import { ItemTrackingPreview, type SerialPreview } from './ItemTrackingPreview.tsx'
import { ItemGodownPreview } from './ItemGodownPreview.tsx'
import { ItemPartyReportPreview } from './ItemPartyReportPreview.tsx'
import { StockDetailsPreview, type StockMovementPreview } from './StockDetailsPreview.tsx'
import type { BatchRowPreview } from './BatchDialogPreview.tsx'
import type { ItemBatchPreview } from './CreateItemPreview.tsx'
import '../parties/party-details.css'

type PreviewDetailItem = { name: string; code: string; category: string; quantity: number; unit: string; sale: number; purchase: number; batch: ItemBatchPreview | null; serials?: readonly SerialPreview[] | undefined }

const detailTabs = [
  ['Item Details', ClipboardList],
  ['Stock Details', Boxes],
  ['Party Wise Report', Package],
  ['Godown', Warehouse],
] as const

function DetailCard({ title, values }: { title: string; values: readonly (readonly [string, string])[] }) {
  return <section className="party-profile-card">
    <h2>{title}</h2>
    <dl className="party-profile-values">{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </section>
}

export function ItemDetailsPreview({ item, items, lowStockAt, onSelect, onBack, onCreate, onBarcode, onAdjust, onEdit, onDelete, onRenameSerial, extraBatches, movements, onSaveBatch, onDeleteBatch, inventory, onStockAction }: {
  inventory?: InventoryIntegration | undefined
  onStockAction?: (action: StockAction) => void
  item: PreviewDetailItem
  items: readonly PreviewDetailItem[]
  lowStockAt: number
  onSelect: (code: string) => void
  onBack: () => void
  onCreate: () => void
  onBarcode: () => void
  onAdjust: () => void
  onEdit: () => void
  onDelete: () => void
  movements: readonly StockMovementPreview[]
  extraBatches: readonly BatchRowPreview[]
  onSaveBatch: (previous: string | null, row: BatchRowPreview) => void
  onDeleteBatch: (row: BatchRowPreview) => void
  onRenameSerial: (previous: string, next: string) => void
}) {
  const serialized = !!item.serials
  const tabs = detailTabs.slice(0, serialized ? 3 : detailTabs.length)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState(0)
  const id = useId()
  const liveItem = inventory?.catalog.data?.items.find(row => row.id === item.code)
  const search = query.trim().toLowerCase()
  const visible = items.filter(row => row.name.toLowerCase().includes(search) || row.code.includes(search) || row.serials?.some(serial => serial.number.toLowerCase().includes(search)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const quantity = formatQty(item.quantity) + ' ' + item.unit
  const status = item.quantity <= 0 ? 'Out of Stock' : (liveItem ? liveItem.lowStock : item.quantity <= lowStockAt) ? 'Low Stock' : 'In Stock'

  return <section className="party-detail-page inventory-detail" aria-label="Item details">
    <aside className="party-detail-sidebar" aria-label="Inventory items">
      <label className="party-detail-search"><Search size={16} /><input aria-label="Search items" placeholder={serialized ? 'Search by name or serial no.' : 'Search by name or code'} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <button className="party-add-shipping" type="button" disabled={inventory && !inventory.canWrite} onClick={onCreate}>+ Create Item</button>
      <select className="party-detail-mobile-select" aria-label="Select item" value={visible.some(row => row.code === item.code) ? item.code : ''} onChange={event => { if (event.target.value) onSelect(event.target.value) }}>
        <option value="">Select item</option>
        {visible.map(row => <option key={row.code} value={row.code}>{row.name}</option>)}
      </select>
      <div className="party-detail-list">
        {visible.map(row => <button type="button" key={row.code} aria-current={row.code === item.code ? 'true' : undefined} onClick={() => onSelect(row.code)}>
          <span><strong>{row.name}</strong>{row.batch && <span className="inventory-preview">Batched</span>}{row.serials && <span className="inventory-preview">Serialized</span>}</span><span className="party-detail-balance">{formatQty(row.quantity)} {row.unit}</span>
        </button>)}
        {!visible.length && <p className="party-detail-no-matches">No items found.</p>}
      </div>
    </aside>
    <div className="party-detail-main">
      <header className="party-detail-header">
        <div><button type="button" className="party-detail-button inventory-detail-icon" aria-label="Back to Inventory" title="Back to Inventory" onClick={onBack}><ArrowLeft size={19} /></button>
          <h1>{item.name}</h1><span className="inventory-preview">{status}</span><span className="party-detail-preview">Preview</span>
        </div>
        <div className="party-detail-header-actions">
          {!serialized && <button type="button" className="party-detail-button" onClick={onBarcode} disabled={!!inventory} title={inventory ? 'Item barcode is not supported by the API' : undefined}><Barcode size={15} /> View Barcode</button>}
          <button type="button" className="party-detail-button" onClick={onAdjust} disabled={serialized || (inventory && !inventory.canWrite)} title={serialized ? 'Serial adjustments are unavailable in preview' : undefined}><Boxes size={15} /> Adjust Stock</button>
          <button type="button" className="party-detail-button" disabled={inventory && !inventory.canWrite} onClick={onEdit}><SquarePen size={15} /> Edit</button>
          <button type="button" className="party-detail-button inventory-detail-icon" disabled={inventory && !inventory.canWrite} aria-label="Delete item" title="Delete item" onClick={onDelete}><Trash2 className="text-danger" size={16} /></button>
        </div>
      </header>
      <div className="party-detail-tabs" role="tablist" aria-label="Item detail views">
        {tabs.map(([label, Icon], index) => <button type="button" role="tab" key={label} id={id + index} aria-selected={tab === index}
          aria-controls={id + '-panel'} tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={event => {
            const next = event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : null
            if (next === null) return
            event.preventDefault()
            setTab(next)
            document.getElementById(id + next)?.focus()
          }}><Icon size={15} />{label}</button>)}
      </div>
      <div id={id + '-panel'} role="tabpanel" tabIndex={0} aria-labelledby={id + tab} className="party-detail-content party-detail-profile">
        {tab === 0 && <><div className="party-profile-columns">
          <div><DetailCard title="General Details" values={[
            ['Item Name', item.name], ['Item Code', liveItem ? '—' : item.code], ['Category', item.category || '—'], ['Current Stock', quantity],
            ['Stock Value', '—'], ['Low Stock Quantity', liveItem?.lowStockAtMilli === null ? '—' : formatQty(liveItem?.lowStockAtMilli ?? lowStockAt) + ' ' + item.unit],
          ]} /></div>
          <div><DetailCard title="Pricing Details" values={[
            ['Sales Price', formatINR(item.sale)], ['Purchase Price', formatINR(item.purchase)], ['GST Tax Rate', liveItem ? `${formatScaledInteger(liveItem.gstRateBp, 2)}%` : '—'], ['HSN Code', liveItem?.hsn || '—'],
          ]} />{!item.batch && !serialized && <DetailCard title="Stock Details" values={[[ 'Measuring Unit', item.unit ], [ 'Secondary Unit', '—' ], [ 'Batching', item.batch ? 'Enabled' : 'Disabled' ], [ 'Serialisation', '—' ]]} />}</div>
        </div>
        {(item.batch || serialized) && <ItemTrackingPreview batch={item.batch} serials={item.serials ?? []}
          sale={item.sale} purchase={item.purchase} quantity={item.quantity} unit={item.unit} itemName={item.name} extraBatches={extraBatches} onSaveBatch={onSaveBatch} onDeleteBatch={onDeleteBatch} onRenameSerial={onRenameSerial} />}
        </>}
        {tab === 1 && <>
          {inventory?.canWrite && <div className="inventory-actions"><button type="button" className="party-detail-button" disabled={!inventory.godowns.data?.length} onClick={() => onStockAction?.('Opening Stock')}>Record Opening Stock</button></div>}
          {inventory?.history.refreshing && <RefreshIndicator />}
          {inventory?.history.error && <AsyncError title="Could not load stock movements." onRetry={inventory.history.retry} />}
          {inventory?.history.pending ? <ContentSkeleton label="Loading stock movements" /> : (!inventory || inventory.history.data) && <StockDetailsPreview live={!!inventory} movements={inventory ? (inventory.history.data?.movements ?? []).map(row => ({ date: row.date, type: row.reason.replaceAll('_', ' '), quantity: row.qtyMilli, closing: null })) : movements} unit={item.unit} batched={!!item.batch} />}
          {inventory && <div className="inventory-actions"><button type="button" disabled={!inventory.offset} onClick={() => inventory.setOffset(Math.max(0, inventory.offset - 50))}>Previous</button><button type="button" disabled={inventory.history.data?.nextOffset == null} onClick={() => { if (inventory.history.data?.nextOffset != null) inventory.setOffset(inventory.history.data.nextOffset) }}>Next</button></div>}
        </>}
        {tab === 2 && <ItemPartyReportPreview itemCode={item.code} live={!!inventory} />}
        {tab === 3 && <ItemGodownPreview name={item.name} unit={item.unit} quantity={item.quantity} batch={item.batch} extraBatches={extraBatches} inventory={inventory} onTransfer={() => onStockAction?.('Transfer Stock')} />}
      </div>
    </div>
  </section>
}
