import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ScanBarcode, Search } from 'lucide-react'
import { useBarcodeScanner } from '../../hooks/useBarcodeScanner.ts'
import { formatINR, formatQty, mulDiv, QTY_SCALE } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import type { InventoryItem } from '../inventory/InventoryIntegration.ts'
import { workspaceButton } from '../workspaceControls.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import './invoice-item-picker.css'

export type InvoiceItemCatalog = { items: InventoryItem[]; categories: { id: string; name: string }[] }
export type InvoiceGodown = { id: string; name: string; stock: number }
export type InvoiceItemSelection = { item: InventoryItem; quantity: number; quantities: Record<string, number> }

const action = workspaceButton + ' enabled:cursor-pointer'
const primary = action + ' bg-primary font-semibold text-white'
const add = action + ' bg-primary/10 font-semibold text-primary-deep'

export function InvoiceItemPicker({ scanMode, scope, loadItems, loadGodowns, initial, showPurchasePrice, renderCreateItem, onClose, onConfirm }: {
  scanMode: boolean
  scope: string
  loadItems: () => Promise<InvoiceItemCatalog>
  loadGodowns: (itemId: string) => Promise<InvoiceGodown[]>
  initial: InvoiceItemSelection[]
  showPurchasePrice: boolean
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
  const catalog = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-items', scope], queryFn: loadItems, retry: false })
  const rows = (catalog.data?.items ?? []).filter(item => {
    const categoryName = catalog.data?.categories.find(entry => entry.id === item.categoryId)?.name
    return (!category || item.categoryId === category) &&
      (!scanMode || search.trim() || selected.some(entry => entry.item.id === item.id)) &&
      (!selectedOnly || selected.some(entry => entry.item.id === item.id)) &&
      [item.name, item.sku, item.hsn, categoryName].some(value => value?.toLowerCase().includes(search.trim().toLowerCase()))
  })
  const total = selected.reduce((sum, line) => sum + mulDiv(line.item.salePricePaise, line.quantity, QTY_SCALE), 0)
  const ready = !catalog.isError && !catalog.isPaused && !catalog.isPending
  const canConfirm = ready && (selected.length > 0 || initial.length > 0)
  const scan = (value: string) => {
    const code = value.trim().toLowerCase()
    if (!scanMode || editing || !ready || !code) return
    const matches = catalog.data?.items.filter(item => item.sku?.toLowerCase() === code) ?? []
    if (matches.length === 1) {
      setSearch('')
      setScanMessage('')
      setEditing(matches[0]!)
    } else {
      setCategory('')
      setSelectedOnly(false)
      setSearch(value.trim())
      setScanMessage(matches.length ? 'Multiple items match this barcode. Select the item below.' : 'No item matches this barcode.')
    }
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

  return <>
    <Modal title="Add Items to Bill" className="invoice-picker invoice-picker-wide" onClose={onClose}>
      <div className="flex flex-wrap items-center gap-2 p-3">
        <label className="invoice-picker-search flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded border border-border px-3 focus-within:border-primary">
          <Search size={16} aria-hidden="true" />
          <input autoFocus aria-label="Search items" className="min-w-0 flex-1 outline-none" placeholder="Search by item, HSN, SKU or category" value={search}
            onChange={event => { setSearch(event.target.value); setScanMessage('') }}
            onKeyDown={event => { if (scanMode && event.key === 'Enter') { event.preventDefault(); scan(search) } }} />
          {scanMode && <ScanBarcode size={16} aria-hidden="true" />}
        </label>
        <select aria-label="Category" className={action} value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">Select Category</option>{catalog.data?.categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <button type="button" className={primary} disabled={!renderCreateItem} onClick={() => setCreatingItem(true)}>Create New Item</button>
      </div>
      {scanMessage && <p className="px-3 pb-2 text-ink-muted" role="status">{scanMessage}</p>}
      <div className="mx-3 overflow-auto rounded border border-border">
        <table className="w-full min-w-[600px] text-left [&_td]:border-b [&_td]:border-border [&_td]:px-3 [&_td]:py-2 [&_th]:px-3 [&_th]:py-2">
          <thead className="sticky top-0 bg-surface-sunken"><tr><th>Item Name</th><th>Item Code</th><th>Stock</th><th>Sales Price</th>{showPurchasePrice && <th>Purchase Price</th>}<th>Quantity</th></tr></thead>
          <tbody>{!ready || !rows.length ? <tr><td colSpan={showPurchasePrice ? 6 : 5}>
            {catalog.isError || catalog.isPaused ? <>Could not load items. <button type="button" className="cursor-pointer underline" onClick={() => { void catalog.refetch() }}>Retry</button></> : ready ? scanMode && !search.trim()
              ? <div className="grid min-h-64 place-items-center text-ink-muted">Scan items to add them to your invoice</div>
              : 'No items found.' : 'Loading items…'}
          </td></tr> : rows.map(item => {
            const quantity = selected.find(entry => entry.item.id === item.id)?.quantity
            return <tr key={item.id}>
              <td>{item.name}</td><td>{item.sku ?? '—'}</td><td>{formatQty(item.stockQtyMilli)} {item.unit}</td>
              <td>{formatINR(item.salePricePaise)}</td>{showPurchasePrice && <td>{formatINR(item.purchasePricePaise)}</td>}
              <td><button type="button" className={add + ' w-full'} aria-label={'Set quantity for ' + item.name} onClick={() => setEditing(item)}>{quantity ? formatQty(quantity) + ' ' + item.unit : '+ Add'}</button></td>
            </tr>
          })}</tbody>
        </table>
      </div>
      <div className="mx-3 flex items-center justify-between gap-2 border border-t-0 border-border bg-bg px-3 py-2">
        <button type="button" className="cursor-pointer text-primary-deep" aria-pressed={selectedOnly} onClick={() => setSelectedOnly(value => !value)}>{selectedOnly ? 'Show all items' : `Show ${selected.length} item(s) selected`}</button>
        <span>{formatINR(total)}</span><span>{formatQty(selected.reduce((sum, line) => sum + line.quantity, 0))}</span>
      </div>
      <footer className="invoice-picker-footer">
        <span className="mr-auto text-xs text-ink-muted">Tab to choose an item · F7 to add to bill</span>
        <button type="button" className={action} onClick={onClose}>Cancel [ESC]</button>
        <button type="button" className={primary} disabled={!canConfirm} onClick={() => onConfirm(selected)}>Add to Bill [F7]</button>
      </footer>
    </Modal>
    {creatingItem && renderCreateItem?.(() => {
      setCreatingItem(false)
      // Confirmed item writes invalidate this query through the integration.
      // Closing/cancelling the editor alone must not reload the catalogue.
    })}
    {editing && <GodownPicker scope={scope} item={editing} loadGodowns={loadGodowns} initial={selected.find(line => line.item.id === editing.id)?.quantities}
      onClose={() => setEditing(null)} onSave={quantities => {
        const quantity = Object.values(quantities).reduce((sum, value) => sum + value, 0)
        setSelected(lines => [...lines.filter(line => line.item.id !== editing.id), ...(quantity ? [{ item: editing, quantity, quantities }] : [])])
        setEditing(null)
      }} />}
  </>
}

function GodownPicker({ scope, item, loadGodowns, initial, onClose, onSave }: {
  scope: string; item: InventoryItem; loadGodowns: (id: string) => Promise<InvoiceGodown[]>
  initial: Record<string, number> | undefined; onClose: () => void; onSave: (quantities: Record<string, number>) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const [quantities, setQuantities] = useState(initial ?? {})
  const godowns = useQuery({ ...workspaceReadPolicy, queryKey: ['invoice-godowns', scope, item.id], queryFn: () => loadGodowns(item.id), retry: false })
  const rows = godowns.data ?? []
  const update = (id: string, quantity: number) => setQuantities(current => ({ ...current, [id]: quantity }))
  const canSave = godowns.isSuccess && Object.entries(quantities).every(([id, quantity]) => quantity === 0 || rows.some(row => row.id === id && quantity <= row.stock))

  return <Modal title="Add Item by Godown" className="invoice-picker" onClose={onClose}>
    <div className="p-3"><span className="text-ink-muted">Item Name</span><p className="mt-1">{item.name}</p></div>
    <div className="flex justify-between border-b border-border px-3 py-2 text-ink-muted"><span>Godown</span><span>Stock Quantity</span></div>
    <div className="min-h-0 overflow-auto">
      {godowns.isError || godowns.isPaused ? <p className="p-3">Could not load stock. <button type="button" className="cursor-pointer underline" onClick={() => { void godowns.refetch() }}>Retry</button></p>
        : godowns.isPending ? <p className="p-3">Loading stock…</p>
        : !showAll && !rows.some(row => row.stock > 0 || quantities[row.id]) ? <p className="p-3">No godowns with available stock.</p> : null}
      {rows.filter(row => showAll || row.stock > 0 || quantities[row.id]).map(row => {
        const quantity = quantities[row.id] ?? 0
        return <div key={row.id} className="flex items-center justify-between gap-3 border-b border-border p-3">
          <div>{row.name}<small className="mt-1 block text-ink-muted">Stock: {formatQty(row.stock)} {item.unit}</small></div>
          {quantity > 0 ? <div className="flex items-center gap-2 rounded border border-border p-1">
            <button type="button" className={add} aria-label={'Decrease quantity in ' + row.name} onClick={() => update(row.id, Math.max(0, quantity - QTY_SCALE))}>−</button>
            <span>{formatQty(quantity)}</span>
            <button type="button" className={add} disabled={quantity >= row.stock} aria-label={'Increase quantity in ' + row.name} onClick={() => update(row.id, Math.min(row.stock, quantity + QTY_SCALE))}>+</button>
            <span className="bg-bg px-2">{item.unit}</span>
          </div> : <button type="button" className={add + ' min-w-24'} disabled={row.stock <= 0} onClick={() => update(row.id, Math.min(row.stock, QTY_SCALE))}>+ Add</button>}
        </div>
      })}
    </div>
    {godowns.isSuccess && <button type="button" className="cursor-pointer p-3 text-left text-primary-deep" onClick={() => setShowAll(value => !value)}>{showAll ? 'Hide Godowns With No Stock' : 'View All Godowns'}</button>}
    <footer className="invoice-picker-footer"><button type="button" className={action} onClick={onClose}>Cancel</button><button type="button" className={primary} disabled={!canSave} onClick={() => onSave(quantities)}>Save</button></footer>
  </Modal>
}
