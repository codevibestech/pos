import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceDirectoryLayout, WorkspaceDirectorySearch, WorkspaceDirectorySidebar } from '../../components/WorkspaceDirectory.tsx'
import { WorkspaceDetailCard, WorkspaceDetailValues } from '../../components/WorkspaceDetailCard.tsx'
import { WorkspaceBackButton } from '../../components/WorkspaceBackButton.tsx'
import { WorkspaceTabGroup, WorkspaceTabPanel } from '../../components/WorkspaceTabs.tsx'
import { useQuery } from "@tanstack/react-query"
import { workspaceReadPolicy } from "../readPolicy.ts"
import { useDebouncedItemSearch } from "./useItemSearch.ts"
import { useId, useState, type ReactNode } from 'react'
import { Barcode, Boxes, ClipboardList, Package, SquarePen, Trash2, Warehouse } from 'lucide-react'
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
import { IconButton, Button } from '../../components/Button.tsx'
import type { BatchRowPreview } from './BatchDialogPreview.tsx'
import type { ItemBatchPreview } from './CreateItemPreview.tsx'
import { FormSelect } from '../../components/FormControls.tsx'

type PreviewDetailItem = { name: string; code: string; category: string; quantity: number; unit: string; sale: number; purchase: number; batch: ItemBatchPreview | null; serials?: readonly SerialPreview[] | undefined }

const detailTabs = [
  ['Item Details', ClipboardList],
  ['Stock Details', Boxes],
  ['Party Wise Report', Package],
  ['Godown', Warehouse],
] as const
const tabOptions = detailTabs.map(([label, Icon], id) => ({ id, label, icon: <Icon size={15} /> }))

function DetailCard({ title, values, actions }: { title: string; values: readonly (readonly [string, string])[]; actions?: ReactNode }) {
  return <WorkspaceDetailCard title={title}>
    <WorkspaceDetailValues items={values} />
    {actions && <div className="px-3 pb-3">{actions}</div>}
  </WorkspaceDetailCard>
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
  const [requestedTab, setTab] = useState(0)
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
  const tabs = serialized ? tabOptions.slice(0, 3) : tabOptions
  const tab = tabs.some((option) => option.id === requestedTab) ? requestedTab : 0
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

  return <WorkspaceDirectoryLayout className="inventory-detail" contentClassName="workspace-record-content"
    contentLabel="Item details" sidebar={
      <WorkspaceDirectorySidebar label="Inventory items" cardRows toolbar={<>
        <WorkspaceDirectorySearch label="Search items" placeholder={serialized ? 'Search by name or serial no.' : 'Search by name or code'}
          value={query} maxLength={200} onChange={(value) => { setQuery(value); setPage(1) }} />
        <Button className="inventory-directory-create" type="button" disabled={inventory && !inventory.canWrite} onClick={onCreate}>+ Create Item</Button>
      </>} mobilePicker={
        <FormSelect aria-label="Select item" value={visible.some(row => row.code === item.code) ? item.code : ''}
          onChange={event => { if (event.target.value) onSelect(event.target.value) }}>
          <option value="">Select item</option>
          {visible.map(row => <option key={row.code} value={row.code}>{row.name}</option>)}
        </FormSelect>
      }>
        {visible.map(row => <Button className="workspace-directory-entry inventory-directory-entry" type="button" key={row.code}
          aria-current={row.code === item.code ? 'true' : undefined} onClick={() => onSelect(row.code)}>
          <span><strong>{row.name}</strong>{row.batch && <span className="inventory-preview">Batched</span>}{row.serials && <span className="inventory-preview">Serialized</span>}</span><span className="workspace-directory-entry-value">{formatQty(row.quantity)} {row.unit}</span>
        </Button>)}
        {paged && (list.isError || list.isPaused) ? <AsyncError title="Could not load items." onRetry={() => { void list.refetch() }} /> :
          paged && list.isPending ? <ContentSkeleton label="Loading items" cards={2} /> :
          !visible.length && <p className="workspace-directory-empty">No items found.</p>}
        {paged && list.data && list.data.totalCount > list.data.perPage && <div className="inventory-toolbar" aria-label="Item pages">
          <PagePagination page={page} pageInfo={list.data} maxPage={10000} onPageChange={setPage} status={`Page ${page}`} />
        </div>}
      </WorkspaceDirectorySidebar>
    }>
      <WorkspaceHeader
        className="workspace-record-header"
        title={item.name}
        groupHeading
        leading={<WorkspaceBackButton className="workspace-record-button inventory-detail-icon" label="Back to Inventory" title="Back to Inventory" iconSize={19} onBack={onBack} />}
        badge={<>
          <span className="inventory-preview">{status}</span>
          {!inventory && <span className="workspace-record-preview">Preview</span>}
        </>}
        actionsClassName="workspace-record-actions"
        actions={<>
          {!serialized && <Button type="button" className="workspace-record-button" onClick={onBarcode}><Barcode size={15} /> Print Barcode</Button>}
          <StockAdjustmentAction className="workspace-record-button" reason={adjustmentBlockReason} onClick={onAdjust} withIcon />
          <Button type="button" className="workspace-record-button" disabled={inventory && !inventory.canWrite} onClick={onEdit}><SquarePen size={15} /> Edit</Button>
          <IconButton type="button" className="workspace-record-button inventory-detail-icon" disabled={inventory && !inventory.canWrite} aria-label="Delete item" title="Delete item" onClick={onDelete}><Trash2 className="text-danger" size={16} /></IconButton>
        </>}
      />
      <WorkspaceTabGroup id={id} className="workspace-record-tabs" label="Item detail views" options={tabs} value={tab} onChange={setTab} />
      <WorkspaceTabPanel groupId={id} tab={tab} className="workspace-record-panel workspace-record-panel--profile">
        {tab === 0 && <><div className="workspace-detail-columns">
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
          <div><DetailCard title="Pricing Details" actions={management && <Button className="workspace-record-button" aria-expanded={pricingOpen} onClick={() => setPricingOpen(open => !open)}>Wholesale &amp; Party Pricing</Button>} values={[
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
      </WorkspaceTabPanel>
  </WorkspaceDirectoryLayout>
}
