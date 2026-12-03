import { useState } from 'react'
import { Search, X } from 'lucide-react'
import { SearchSelect } from '../../components/SearchSelect.tsx'
import { MAIN_GODOWN } from '@pos/contracts'
import { formatQty } from '@pos/domain'
import { TransferBatchPreview, type BatchRowPreview } from './BatchDialogPreview.tsx'
import type { ItemBatchPreview } from './CreateItemPreview.tsx'
import type { InventoryIntegration } from './InventoryIntegration.ts'
import { AsyncError, ContentSkeleton, RefreshIndicator } from '../../components/AsyncState.tsx'
import { FormInput } from '../../components/FormControls.tsx'

const location = 'Main Godown'

export function ItemGodownPreview({ name, unit, quantity, batch, extraBatches, inventory, onTransfer }: {
  inventory?: InventoryIntegration | undefined
  onTransfer?: () => void
  name: string
  unit: string
  quantity: number
  batch: ItemBatchPreview | null
  extraBatches: readonly BatchRowPreview[]
}) {
  const [search, setSearch] = useState('')
  const [transfer, setTransfer] = useState(false)
  const query = search.trim().toLowerCase()
  const batchOptions = batch ? [batch, ...extraBatches].map(row => ({ id: row.number, label: row.number })) : []
  const selectedBatch = batchOptions.find(option => option.id === search)
  const visible = batch || location.toLowerCase().includes(query)
  const rows = inventory?.balances.data?.balances.map(row => {
    const godown = inventory.godowns.data?.find(location => location.id === row.godownId)
    return { ...row, name: godown?.name ?? (row.godownId === MAIN_GODOWN ? location : row.godownId), address: godown?.address }
  }).filter(row => row.name.toLowerCase().includes(query))
  const available = !selectedBatch ? quantity : selectedBatch.id === batch?.number
    ? quantity - extraBatches.reduce((sum, row) => sum + row.quantity, 0)
    : extraBatches.find(row => row.number === selectedBatch.id)?.quantity ?? 0

  return <>
    <section className="party-profile-card inventory-tracking" aria-label="Stock by godown">
      <header>
        {batch ? <div className="inventory-batch-search">
          <SearchSelect label="Search Batch" placeholder="Search Batch" hideLabel options={batchOptions} value={selectedBatch?.id ?? ''} onChange={value => { if (value) setSearch(value) }} />
          {selectedBatch && <button type="button" aria-label="Clear batch filter" title="Clear batch filter" onClick={() => setSearch('')}><X size={15} /></button>}
        </div> : <div className="inventory-godown-search">
          <Search size={15} aria-hidden="true" />
          <FormInput aria-label="Search godown" placeholder="Search godown" value={search} onChange={event => setSearch(event.target.value)} />
          {search && <button type="button" aria-label="Clear search" title="Clear search" onClick={() => setSearch('')}><X size={15} /></button>}
        </div>}
        <button type="button" className="party-detail-button inventory-actions" disabled={inventory && (!inventory.canWrite || (inventory.godowns.data?.filter(row => !row.archived).length ?? 0) < 2)} onClick={() => { if (inventory) onTransfer?.(); else setTransfer(true) }}>Transfer Stock</button>
      </header>
      {inventory?.balances.error && <AsyncError title="Could not load item stock by godown." onRetry={inventory.balances.retry} />}
      {inventory?.balances.refreshing && <RefreshIndicator />}
      {inventory?.balances.pending ? <ContentSkeleton label="Loading item stock by godown" /> : <div className="inventory-table-wrap">
        <table>
          <thead><tr><th scope="col">Godown Name</th><th scope="col">Stock Available</th><th scope="col">Address</th></tr></thead>
          <tbody>{inventory ? (rows?.length ? rows.map(row => <tr key={row.godownId}><td>{row.name}</td><td>{formatQty(row.qtyMilli)} {unit}</td><td>{row.address || '—'}</td></tr>) : !inventory.balances.error && <tr><td colSpan={3}>No godown stock matches your search.</td></tr>) : visible ? <tr><td>{location}</td><td>{formatQty(available)} {unit}</td><td>—</td></tr>
            : <tr><td colSpan={3}>No godown stock matches your search.</td></tr>}</tbody>
        </table>
      </div>}
    </section>
    {transfer && <TransferBatchPreview title={'Transfer Stock · ' + name} unit={unit} onClose={() => setTransfer(false)} />}
  </>
}
