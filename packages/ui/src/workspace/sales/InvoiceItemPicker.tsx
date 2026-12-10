import { Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ScanBarcode, Search } from 'lucide-react'
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner.ts'
import { formatINR, formatQty, formatScaledInteger, parseExactScaledDecimal, mulDiv, sumPaise, QTY_SCALE } from '@pos/domain'
import type { InventorySearchQuery, PostedTransactionLine, PreviewInvoiceInput } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { ContentSkeleton, TableSkeletonRows } from '../../components/AsyncState.tsx'
import { PagePagination } from '../../components/Pagination.tsx'
import type { InventoryItem } from '../inventory/InventoryIntegration.ts'
import { workspaceButton } from '../workspaceControls.ts'
import { useDebouncedItemSearch } from '../inventory/useItemSearch.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import './invoice-item-picker.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

export type InvoiceItemCatalog = { items: InventoryItem[]; categories: { id: string; name: string }[]; totalCount?: number }
export type InvoiceBatchDetails = Pick<NonNullable<PostedTransactionLine['batchSnapshots']>[number], 'batchId' | 'number' | 'expiresOn' | 'manufacturedOn'>
export type InvoiceGodown = { id: string; name: string; stock: number; godownId?: string; batchId?: string; serialId?: string; batch?: InvoiceBatchDetails }
export type InvoiceItemSelection = { item: InventoryItem; quantity: number; quantities: Record<string, number>; batches?: InvoiceBatchDetails[]; stockAllocations?: PreviewInvoiceInput['lines'][number]['stockAllocations']; serialSelections?: PreviewInvoiceInput['lines'][number]['serialSelections'] }

const action = workspaceButton + ' enabled:cursor-pointer'
const primary = action + ' bg-primary font-semibold text-white'
const add = action + ' bg-primary/10 font-semibold text-primary-deep'

export function InvoiceItemPicker({ scanMode, scope, loadItems, loadGodowns, pagedItems = false, initial, showPurchasePrice, renderCreateItem, onClose, onConfirm, draftDocument, purchase = false }: {
  scanMode: boolean
  scope: string
  loadItems: (query?: InventorySearchQuery) => Promise<InvoiceItemCatalog>
  pagedItems?: boolean
  loadGodowns: (itemId: string, item?: InventoryItem) => Promise<InvoiceGodown[]>
  initial: InvoiceItemSelection[]
  showPurchasePrice: boolean
  purchase?: boolean
  draftDocument?: 'Quotation' | 'Sales Return'
  renderCreateItem?: ((onClose: () => void) => ReactNode) | undefined
  onClose: () => void
  onConfirm: (items: InvoiceItemSelection[]) => void
}) {
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [selectedOnly, setSelectedOnly] = useState(false)
  const [selected, setSelected] = useState(initial)
  const [editing, setEditing] = useState<InventoryItem | null>(null)
  const [creatingItem, setCreatingItem] = useState(false)
  const [scanMessage, setScanMessage] = useState('')
  const cache = useQueryClient()
  const scanRequest = useRef(0)
  useEffect(() => () => { scanRequest.current++ }, [])
  const [page, setPage] = useState(1)
  const searchText = useDebouncedItemSearch(search)
  const pageSize = 25
  const pageQuery = { search: searchText, page, perPage: pageSize, categoryId: category || undefined }
  const catalog = useQuery({
    ...workspaceReadPolicy,
    queryKey: pagedItems ? ['invoice-items', scope, pageQuery] : ['invoice-items', scope],
    queryFn: () => pagedItems ? loadItems(pageQuery) : loadItems(),
    retry: false,
  })
  const totalCount = catalog.data?.totalCount ?? 0
  const matchesLocal = (item: InventoryItem) => {
    const categoryName = catalog.data?.categories.find(entry => entry.id === item.categoryId)?.name
    return (!category || item.categoryId === category) &&
      [item.name, item.sku, item.hsn, categoryName].some(value => value?.toLowerCase().includes(search.trim().toLowerCase()))
  }
  const showSelected = selectedOnly || (scanMode && !search.trim())
  const rows = showSelected
    ? selected.map(entry => entry.item).filter(matchesLocal)
    : pagedItems ? catalog.data?.items ?? [] : (catalog.data?.items ?? []).filter(matchesLocal)
  useEffect(() => {
    const total = catalog.data?.totalCount
    if (pagedItems && total !== undefined && page > 1 && (page - 1) * pageSize >= total)
      setPage(Math.max(1, Math.ceil(total / pageSize)))
  }, [catalog.data, page, pagedItems])
  const total = (() => { try { return sumPaise(selected.map(line => mulDiv(purchase ? line.item.purchasePricePaise : line.item.salePricePaise, line.quantity, QTY_SCALE))) } catch { return null } })()
  const ready = !catalog.isError && !catalog.isPaused && !catalog.isPending
  const canConfirm = ready && total !== null && (selected.length > 0 || initial.length > 0)
  const scan = (value: string) => {
    const code = value.trim()
    if (!scanMode || editing || !code || code.length > 100 || (!pagedItems && !ready)) return
    const generation = ++scanRequest.current
    const showMatches = (matches: InventoryItem[]) => {
      if (generation !== scanRequest.current) return
      setPage(1)
      if (matches.length === 1) {
        setSearch('')
        setScanMessage('')
        setEditing(matches[0]!)
      } else {
        setCategory('')
        setSelectedOnly(false)
        setSearch(code)
        setScanMessage(matches.length ? 'Multiple items match this code. Select the item below.' : 'No item matches this code.')
      }
    }
    if (!pagedItems) {
      showMatches(catalog.data?.items.filter(item => item.sku?.toLowerCase() === code.toLowerCase()) ?? [])
      return
    }
    void cache.fetchQuery({
      ...workspaceReadPolicy,
      queryKey: ['invoice-items', scope, 'scan', code.toLowerCase()],
      queryFn: () => loadItems({ sku: code, perPage: 2 }),
      retry: false,
    }).then(data => showMatches(data.items), () => {
      if (generation === scanRequest.current) setScanMessage('Could not look up this item code. Try scanning again.')
    })
  }
  useBarcodeScanner(scan, scanMode && !editing && !creatingItem)

  useEffect(() => {
    if (editing || creatingItem || !canConfirm) return
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'F7') { event.preventDefault(); onConfirm(selected) }
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [editing, creatingItem, canConfirm, onConfirm, selected])

  const loadingItems = !ready && !catalog.isError && !catalog.isPaused
  const documentLabel = draftDocument ?? 'Bill'

  return <>
    <Modal title={'Add Items to ' + documentLabel} className="invoice-picker invoice-picker-wide" onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 p-3">
        <label className="invoice-picker-search flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded border border-border px-3">
          <Search size={16} aria-hidden="true" />
          <FormInput autoFocus aria-label="Search items" className="min-w-0 flex-1" placeholder="Search by item, HSN, SKU or category" value={search} maxLength={200}
            onChange={event => { scanRequest.current++; setSearch(event.target.value); setScanMessage(''); setPage(1) }}
            onKeyDown={event => { if (scanMode && event.key === 'Enter') { event.preventDefault(); scan(search) } }} />
          {scanMode && <ScanBarcode size={16} aria-hidden="true" />}
        </label>
        <FormSelect aria-label="Category" className={action} value={category} onChange={event => { scanRequest.current++; setCategory(event.target.value); setPage(1) }}>
          <option value="">Select Category</option>{catalog.data?.categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </FormSelect>
        <Button type="button" className={primary} disabled={!renderCreateItem} onClick={() => setCreatingItem(true)}>Create New Item</Button>
      </div>
      {scanMessage && <p className="px-3 pb-2 text-ink-muted" role="status">{scanMessage}</p>}
      <div className="mx-3 overflow-auto rounded border border-border">
        <WorkspaceTable
          embedded
          tableClassName="w-full min-w-[600px] text-left [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2"
          headClassName="sticky top-0 bg-surface-sunken"
          busy={loadingItems || undefined}
          header={<tr><th>Item Name</th><th>Item Code</th><th>Stock</th><th>Sales Price</th>{showPurchasePrice && <th>Purchase Price</th>}<th>Quantity</th></tr>}
        >
          {loadingItems ? <TableSkeletonRows columns={showPurchasePrice ? 6 : 5} /> : !ready || !rows.length ? <tr><td colSpan={showPurchasePrice ? 6 : 5}>
            {catalog.isError || catalog.isPaused ? <>Could not load items. <Button type="button" className="cursor-pointer underline" onClick={() => { void catalog.refetch() }}>Retry</Button></> : scanMode && !search.trim()
              ? <div className="grid min-h-64 place-items-center text-ink-muted">Scan items to add them to your {draftDocument?.toLowerCase() ?? 'invoice'}</div>
              : 'No items found.'}
          </td></tr> : rows.map(item => {
            const quantity = selected.find(entry => entry.item.id === item.id)?.quantity
            return <tr key={item.id}>
              <td>{item.name}</td><td>{item.sku ?? '—'}</td><td>{formatQty(item.stockQtyMilli)} {item.unit}</td>
              <td>{formatINR(item.salePricePaise)}</td>{showPurchasePrice && <td>{formatINR(item.purchasePricePaise)}</td>}
              <td><Button type="button" className={add + ' w-full'} aria-label={'Set quantity for ' + item.name} onClick={() => { scanRequest.current++; setEditing(item) }}>{quantity ? formatQty(quantity) + ' ' + item.unit : '+ Add'}</Button></td>
            </tr>
          })}
        </WorkspaceTable>
        {loadingItems && <span className="sr-only" role="status">Loading items</span>}
      </div>
      {pagedItems && !showSelected && totalCount > pageSize && <div className="mx-3 flex items-center justify-between gap-2 py-2" aria-label="Item pages">
        <PagePagination page={page} pageInfo={{ perPage: pageSize, totalCount }} maxPage={10000}
          onPageChange={setPage} status={`Page ${page} of ${Math.ceil(totalCount / pageSize)}`} buttonClassName={action} />
      </div>}
      <div className="mx-3 flex items-center justify-between gap-2 border border-t-0 border-border bg-bg px-3 py-2">
        <Button type="button" className="cursor-pointer text-primary-deep" aria-pressed={selectedOnly} onClick={() => setSelectedOnly(value => !value)}>{selectedOnly ? 'Show all items' : `Show ${selected.length} item(s) selected`}</Button>
        <span>{total === null ? 'Amount exceeds supported range; reduce quantity.' : formatINR(total)}</span><span>{formatQty(selected.reduce((sum, line) => sum + line.quantity, 0))}</span>
      </div>
      <footer className="invoice-picker-footer">
        <span className="mr-auto text-xs text-ink-muted">Tab to choose an item · F7 to add to {documentLabel.toLowerCase()}</span>
        <Button type="button" className={action} onClick={onClose}>Cancel [ESC]</Button>
        <Button type="button" className={primary} disabled={!canConfirm} onClick={() => onConfirm(selected)}>Add to {documentLabel} [F7]</Button>
      </footer>
    </Modal>
    {creatingItem && renderCreateItem?.(() => {
      setCreatingItem(false)
      // Confirmed item writes invalidate this query through the integration.
      // Closing/cancelling the editor alone must not reload the catalogue.
    })}
    {editing && (draftDocument || editing.type === 'service') ? <VoucherItemQuantity label={draftDocument ? 'Quantity' : 'Service quantity'} item={editing} initial={selected.find(line => line.item.id === editing.id)?.quantity ?? 1000} onClose={() => setEditing(null)} onSave={quantity => {
      setSelected(lines => [...lines.filter(line => line.item.id !== editing.id), ...(quantity ? [{ item: editing, quantity, quantities: {} }] : [])]); setEditing(null)
    }} /> : editing && <GodownPicker purchase={purchase} scope={scope} item={editing} loadGodowns={loadGodowns} initial={selected.find(line => line.item.id === editing.id)?.quantities}
      onClose={() => setEditing(null)} onSave={(quantities, locations) => {
        const quantity = Object.values(quantities).reduce((sum, value) => sum + value, 0)
        const chosen = locations.filter(row => (quantities[row.id] ?? 0) > 0)
        const batches = new Map(chosen.flatMap(row => row.batch ? [[row.batch.batchId, row.batch] as const] : []))
        setSelected(lines => [...lines.filter(line => line.item.id !== editing.id), ...(quantity ? [{ item: editing, quantity, quantities,
          ...(batches.size ? { batches: [...batches.values()] } : {}),
          ...(editing.tracking.mode === 'serial' ? { serialSelections: chosen.map(row => ({ serialId: row.serialId!, godownId: row.godownId! })) } : { stockAllocations: chosen.map(row => ({ godownId: row.godownId ?? row.id, batchId: row.batchId ?? null, qtyMilli: quantities[row.id]! })) }),
        }] : [])])
        setEditing(null)
      }} />}
  </>
}

function GodownPicker({ scope, item, loadGodowns, initial, onClose, onSave, purchase }: {
  purchase: boolean; scope: string; item: InventoryItem; loadGodowns: (id: string, item?: InventoryItem) => Promise<InvoiceGodown[]>
  initial: Record<string, number> | undefined; onClose: () => void; onSave: (quantities: Record<string, number>, locations: InvoiceGodown[]) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const [quantities, setQuantities] = useState(initial ?? {})
  const [quantityText, setQuantityText] = useState<Record<string, string>>({})
  const godowns = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-godowns', scope, item.id, purchase ? 'purchase' : 'sale'], queryFn: () => loadGodowns(item.id, item), retry: false })
  const rows = godowns.data ?? []
  const update = (id: string, quantity: number) => { setQuantities(current => ({ ...current, [id]: quantity })); setQuantityText(current => ({ ...current, [id]: formatScaledInteger(quantity, 3) })) }
  const limit = (row: InvoiceGodown) => row.serialId ? QTY_SCALE : purchase ? Number.MAX_SAFE_INTEGER : row.stock
  const chosenSerials = rows.filter(row => row.serialId && quantities[row.id]).map(row => row.serialId)
  const uniqueSerials = new Set(chosenSerials).size === chosenSerials.length
  const validText = Object.entries(quantityText).every(([id, text]) => { const quantity = parseExactScaledDecimal(text, 3); return quantity !== null && quantity >= 0 && rows.some(row => row.id === id && quantity <= limit(row) && (!row.serialId || quantity === 0 || quantity === 1000)) })
  const canSave = godowns.isSuccess && validText && uniqueSerials && Number.isSafeInteger(Object.values(quantities).reduce((sum, value) => sum + value, 0)) && Object.entries(quantities).every(([id, quantity]) => Number.isSafeInteger(quantity) && quantity >= 0 && (quantity === 0 || rows.some(row => row.id === id && quantity <= limit(row) && (!row.serialId || quantity === 1000))))

  return <Modal title="Add Item by Godown" className="invoice-picker" onClose={onClose}>
    <div className="p-3"><span className="text-ink-muted">Item Name</span><p className="mt-1">{item.name}</p></div>
    <div className="flex justify-between border-b border-border px-3 py-2 text-ink-muted"><span>Godown</span><span>Stock Quantity</span></div>
    <div className="min-h-0 overflow-auto">
      {godowns.isError || godowns.isPaused ? <p className="p-3">Could not load stock. <Button type="button" className="cursor-pointer underline" onClick={() => { void godowns.refetch() }}>Retry</Button></p>
        : godowns.isPending ? <ContentSkeleton label="Loading stock" cards={1} />
        : !rows.some(row => purchase || showAll || row.stock > 0 || quantities[row.id]) ? <p className="p-3">{purchase && item.tracking.mode !== 'none'
          ? 'Register a batch or serial number in Items before receiving tracked stock.' : 'No godowns with available stock.'}</p> : null}
      {rows.filter(row => purchase || showAll || row.stock > 0 || quantities[row.id]).map(row => {
        const quantity = quantities[row.id] ?? 0
        return <div key={row.id} className="flex items-center justify-between gap-3 border-b border-border p-3">
          <div>{row.name}<small className="mt-1 block text-ink-muted">Stock: {formatQty(row.stock)} {item.unit}</small></div>
          {quantity > 0 || Object.hasOwn(quantityText, row.id) ? <div className="flex items-center gap-2 rounded border border-border p-1">
            <Button type="button" className={add} aria-label={'Decrease quantity in ' + row.name} onClick={() => update(row.id, Math.max(0, quantity - QTY_SCALE))}>−</Button>
            <FormInput className="w-20 rounded border border-border px-2 py-1" aria-label={'Quantity in ' + row.name} inputMode="decimal" value={quantityText[row.id] ?? formatScaledInteger(quantity, 3)} aria-invalid={!validText} onChange={event => { const text = event.target.value; setQuantityText(current => ({ ...current, [row.id]: text })); const parsed = parseExactScaledDecimal(text, 3); if (parsed !== null && parsed >= 0) setQuantities(current => ({ ...current, [row.id]: parsed })) }} />
            <Button type="button" className={add} disabled={quantity >= limit(row)} aria-label={'Increase quantity in ' + row.name} onClick={() => update(row.id, Math.min(limit(row), quantity + QTY_SCALE))}>+</Button>
            <span className="bg-bg px-2">{item.unit}</span>
          </div> : <Button type="button" className={add + ' min-w-24'} disabled={limit(row) <= 0} onClick={() => update(row.id, Math.min(limit(row), QTY_SCALE))}>+ Add</Button>}
        </div>
      })}
    </div>
    {!uniqueSerials && <p className="p-3 text-danger" role="alert">Select one godown per serial number.</p>}
    {!purchase && godowns.isSuccess && <Button type="button" className="cursor-pointer p-3 text-left text-primary-deep" onClick={() => setShowAll(value => !value)}>{showAll ? 'Hide Godowns With No Stock' : 'View All Godowns'}</Button>}
    <footer className="invoice-picker-footer"><Button type="button" className={action} onClick={onClose}>Cancel</Button><Button type="button" className={primary} disabled={!canSave} onClick={() => onSave(quantities, rows)}>Save</Button></footer>
  </Modal>
}

function VoucherItemQuantity({ item, initial, label, onSave, onClose }: { item: InventoryItem; initial: number; label: string; onSave: (quantity: number) => void; onClose: () => void }) {
  const [text, setText] = useState(() => formatScaledInteger(initial, 3))
  const quantity = parseExactScaledDecimal(text, 3)
  return <Modal title={'Quantity: ' + item.name} onClose={onClose} className="invoice-picker"><label className="grid gap-2 p-3">{label}<FormInput autoFocus className="rounded border border-border p-2" inputMode="decimal" value={text} aria-invalid={quantity === null || quantity < 0} onChange={event => setText(event.target.value)} /></label><footer className="invoice-picker-footer"><Button type="button" onClick={onClose}>Cancel</Button><Button type="button" disabled={quantity === null || quantity < 0} onClick={() => { if (quantity !== null && quantity >= 0) onSave(quantity) }}>Save</Button></footer></Modal>
}
