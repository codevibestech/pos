import { useQuery } from "@tanstack/react-query"
import { workspaceReadPolicy } from "../readPolicy.ts"
import { useDebouncedItemSearch } from "./useItemSearch.ts"
import { useId, useState, type ReactNode } from 'react'
import { ArrowLeft, Barcode, Boxes, ClipboardList, Package, Search, SquarePen, Trash2, Warehouse } from 'lucide-react'
import { formatINR, formatQty, formatScaledInteger } from '@pos/domain'
import { AsyncError, ContentSkeleton, RefreshIndicator } from '../../components/AsyncState.tsx'
import { PagePagination } from '../../components/Pagination.tsx'
import type { InventoryIntegration } from './InventoryIntegration.ts'
import type { StockAction } from './InventoryEditors.tsx'
import { ItemTrackingPreview, type SerialPreview } from './ItemTrackingPreview.tsx'
import { ItemGodownPreview } from './ItemGodownPreview.tsx'
import { ItemPartyReportPreview } from './ItemPartyReportPreview.tsx'
import { StockDetailsPreview, type StockMovementPreview } from './StockDetailsPreview.tsx'
import { StockHistoryPageControls } from './StockHistoryPageControls.tsx'
import { StockAdjustmentAction } from './StockAdjustmentAction.tsx'
import { ItemBatchesPanel } from './ItemBatchesPanel.tsx'
import { ItemSerialsPanel } from './ItemSerialsPanel.tsx'
import { ItemPricingPanel } from './ItemPricingPanel.tsx'
import { Button } from '../../components/Button.tsx'
import type { BatchRowPreview } from './BatchDialogPreview.tsx'
import type { ItemBatchPreview } from './CreateItemPreview.tsx'
import '../parties/party-details.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

type PreviewDetailItem = { name: string; code: string; category: string; quantity: number; unit: string; sale: number; purchase: number; batch: ItemBatchPreview | null; serials?: readonly SerialPreview[] | undefined }

const detailTabs = [
  ['Item Details', ClipboardList],
  ['Stock Details', Boxes],
  ['Party Wise Report', Package],
  ['Godown', Warehouse],
] as const

function DetailCard({ title, values, actions }: { title: string; values: readonly (readonly [string, string])[]; actions?: ReactNode }) {
  return <section className="party-profile-card">
    <h2>{title}</h2>
    <dl className="party-profile-values">{values.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {actions && <div className="px-3 pb-3">{actions}</div>}
  </section>
}

export function ItemDetailsPreview({ item, items, lowStockAt, onSelect, onBack, onCreate, onBarcode, onAdjust, adjustmentBlockReason, onEdit, onDelete, onRenameSerial, extraBatches, movements, onSaveBatch, onDeleteBatch, inventory, onStockAction }: {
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
  adjustmentBlockReason: string | undefined
  onEdit: () => void
  onDelete: () => void
  movements: readonly StockMovementPreview[]
  extraBatches: readonly BatchRowPreview[]
  onSaveBatch: (previous: string | null, row: BatchRowPreview) => void
  onDeleteBatch: (row: BatchRowPreview) => void
  onRenameSerial: (previous: string, next: string) => void
}) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState(0)
  const [page, setPage] = useState(1)
  const [pricingOpen, setPricingOpen] = useState(false)
  const searchText = useDebouncedItemSearch(query)
  const paged = inventory?.pagedCatalog
  const pageQuery = { search: searchText, page }
  const list = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...(paged?.key ?? ["preview-inventory"]), "sidebar", pageQuery],
    enabled: !!paged,
    queryFn: () => paged!.load(pageQuery),
  })
  const id = useId()
  const liveItem = paged ? inventory?.selectedItem?.data : inventory?.catalog.data?.items.find(row => row.id === item.code)
  const management = inventory?.itemManagement
  const serialized = !!item.serials || (!!management && liveItem?.tracking.mode === 'serial')
  const batched = !!item.batch || (!!management && liveItem?.tracking.mode === 'batch')
  const tabs = detailTabs.slice(0, serialized ? 3 : detailTabs.length)
  const search = query.trim().toLowerCase()
  const visible = paged ? (list.data?.items ?? []).map(row => ({ code: row.id, name: row.name, quantity: row.stockQtyMilli, unit: row.unit, batch: row.tracking.mode === "batch", serials: row.tracking.mode === "serial" })) : items.filter(row => row.name.toLowerCase().includes(search) || row.code.includes(search) || row.serials?.some(serial => serial.number.toLowerCase().includes(search)))
    .sort((a, b) => a.name.localeCompare(b.name))
  const quantity = formatQty(item.quantity) + ' ' + item.unit
  const alternate = liveItem?.alternativeUnit
  const discount = liveItem?.salesDiscount
  const salesDiscount = discount?.kind === 'percent'
    ? formatScaledInteger(discount.basisPoints, 2) + '%'
    : discount?.kind === 'fixed' ? formatINR(discount.amountPaise) : '—'
  const trackingMode = liveItem?.tracking.mode
  const batchNames = new Map(liveItem?.tracking.mode === 'batch' ? liveItem.tracking.batches.map(row => [row.id, row.number] as const) : [])
  const status = item.quantity <= 0 ? 'Out of Stock' : (liveItem ? liveItem.lowStock : item.quantity <= lowStockAt) ? 'Low Stock' : 'In Stock'

  return <section className="party-detail-page inventory-detail" aria-label="Item details">
    <aside className="party-detail-sidebar" aria-label="Inventory items">
      <label className="party-detail-search"><Search size={16} /><FormInput aria-label="Search items" placeholder={serialized ? 'Search by name or serial no.' : 'Search by name or code'} value={query} maxLength={200} onChange={event => { setQuery(event.target.value); setPage(1) }} /></label>
      <button className="party-add-shipping" type="button" disabled={inventory && !inventory.canWrite} onClick={onCreate}>+ Create Item</button>
      <FormSelect className="party-detail-mobile-select" aria-label="Select item" value={visible.some(row => row.code === item.code) ? item.code : ''} onChange={event => { if (event.target.value) onSelect(event.target.value) }}>
        <option value="">Select item</option>
        {visible.map(row => <option key={row.code} value={row.code}>{row.name}</option>)}
      </FormSelect>
      <div className="party-detail-list">
        {visible.map(row => <button type="button" key={row.code} aria-current={row.code === item.code ? 'true' : undefined} onClick={() => onSelect(row.code)}>
          <span><strong>{row.name}</strong>{row.batch && <span className="inventory-preview">Batched</span>}{row.serials && <span className="inventory-preview">Serialized</span>}</span><span className="party-detail-balance">{formatQty(row.quantity)} {row.unit}</span>
        </button>)}
        {paged && (list.isError || list.isPaused) ? <AsyncError title="Could not load items." onRetry={() => { void list.refetch() }} /> :
          paged && list.isPending ? <ContentSkeleton label="Loading items" cards={2} /> :
          !visible.length && <p className="party-detail-no-matches">No items found.</p>}
        {paged && list.data && list.data.totalCount > list.data.perPage && <div className="inventory-toolbar" aria-label="Item pages">
          <PagePagination page={page} pageInfo={list.data} maxPage={10000} onPageChange={setPage} status={`Page ${page}`} />
        </div>}
      </div>
    </aside>
    <div className="party-detail-main">
      <header className="party-detail-header">
        <div><button type="button" className="party-detail-button inventory-detail-icon" aria-label="Back to Inventory" title="Back to Inventory" onClick={onBack}><ArrowLeft size={19} /></button>
          <h1>{item.name}</h1><span className="inventory-preview">{status}</span>{!inventory && <span className="party-detail-preview">Preview</span>}
        </div>
        <div className="party-detail-header-actions">
          {!serialized && <button type="button" className="party-detail-button" onClick={onBarcode}><Barcode size={15} /> Print Barcode</button>}
          <StockAdjustmentAction className="party-detail-button" reason={adjustmentBlockReason} onClick={onAdjust} withIcon />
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
            ['Item Name', item.name], ['Item Code', liveItem ? (liveItem.sku ?? '—') : item.code], ['Category', item.category || '—'], ['Current Stock', quantity],
            ...(liveItem ? [
              ['Item Type', liveItem.type === 'service' ? 'Service' : 'Product'],
              ['Description', liveItem.description || '—'],
              ['Show Item in Online Store', liveItem.showInOnlineStore ? 'Yes' : 'No'],
              ['Item Image', liveItem.image ? 'Placeholder' : '—'],
            ] as const : []),
            ['Stock Value', '—'], ['Low Stock Quantity', liveItem?.lowStockAtMilli === null ? '—' : formatQty(liveItem?.lowStockAtMilli ?? lowStockAt) + ' ' + item.unit],
          ]} />{liveItem && liveItem.customFields.length > 0 && <DetailCard title="Custom Fields"
            values={liveItem.customFields.map(field => [field.name, field.value] as const)} />}</div>
          <div><DetailCard title="Pricing Details" actions={management && <Button className="party-detail-button" aria-expanded={pricingOpen} onClick={() => setPricingOpen(open => !open)}>Wholesale &amp; Party Pricing</Button>} values={[
            ['Sales Price', formatINR(item.sale)], ['Purchase Price', formatINR(item.purchase)], ['GST Tax Rate', liveItem ? `${formatScaledInteger(liveItem.gstRateBp, 2)}%` : '—'], ['HSN Code', liveItem?.hsn || '—'],
            ...(liveItem ? [['Default Sales Discount', salesDiscount]] as const : []),
          ]} />{(liveItem || (!item.batch && !serialized)) && <DetailCard title="Stock Details" values={[[ 'Measuring Unit', item.unit ], [ 'Secondary Unit', alternate ? '1 ' + alternate.unit + ' = ' + formatQty(alternate.primaryQtyMilli) + ' ' + item.unit : '—' ], [ 'Batching', batched ? 'Enabled' : 'Disabled' ], [ 'Serialisation', trackingMode === 'serial' ? 'Enabled' : liveItem ? 'Disabled' : '—' ]]} />}</div>
        </div>
        {pricingOpen && management && liveItem && <ItemPricingPanel item={liveItem} management={management} canWrite={inventory.canWrite} />}
        {management && liveItem && batched && <ItemBatchesPanel item={liveItem} inventory={inventory} management={management} />}
        {management && liveItem && serialized && <ItemSerialsPanel item={liveItem} inventory={inventory} management={management} />}
        {!management && (item.batch || serialized) && <ItemTrackingPreview batch={item.batch} serials={item.serials ?? []}
          sale={item.sale} purchase={item.purchase} quantity={item.quantity} unit={item.unit} itemName={item.name} extraBatches={extraBatches} onSaveBatch={onSaveBatch} onDeleteBatch={onDeleteBatch} onRenameSerial={onRenameSerial} />}
        </>}
        {tab === 1 && <>
          {inventory?.history.refreshing && <RefreshIndicator />}
          {inventory?.history.error && <AsyncError title="Could not load stock movements." onRetry={inventory.history.retry} />}
          {inventory?.history.pending ? <ContentSkeleton label="Loading stock movements" /> : (!inventory || inventory.history.data) && <StockDetailsPreview live={!!inventory} movements={inventory ? (inventory.history.data?.movements ?? []).map(row => {
            const batch = row.batchId ? batchNames.get(row.batchId) : undefined
            return { date: row.date, type: row.reason.replaceAll('_', ' '), quantity: row.qtyMilli, closing: null, ...(batch && { batch }) }
          }) : movements} unit={item.unit} batched={batched} />}
          {inventory && <div className="inventory-actions"><StockHistoryPageControls offset={inventory.offset} nextOffset={inventory.history.data?.nextOffset} onChange={inventory.setOffset} /></div>}
        </>}
        {tab === 2 && <ItemPartyReportPreview itemCode={item.code} live={!!inventory} />}
        {tab === 3 && (management && liveItem && batched ? <ItemBatchesPanel item={liveItem} inventory={inventory} management={management} /> :
          <ItemGodownPreview name={item.name} unit={item.unit} quantity={item.quantity} batch={item.batch} extraBatches={extraBatches} inventory={inventory} onTransfer={() => onStockAction?.('Transfer Stock')} />)}
      </div>
    </div>
  </section>
}
