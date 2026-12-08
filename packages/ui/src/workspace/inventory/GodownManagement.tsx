import { LocalRecordSyncStatus } from '../sync/LocalChangeIndicators.tsx';
import { Button, IconButton } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRightLeft, Pencil, Search, Trash2 } from 'lucide-react'
import { MAIN_GODOWN, transferStockSchema, itemBatchMutationSchema, type Godown, type ItemBatchMutation } from '@pos/contracts'
import { formatINR, formatQty, parseScaledDecimal } from '@pos/domain'
import { uuidv7 } from 'uuidv7'
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { GodownEditor, InventoryForm } from './InventoryEditors.tsx'
import type { InventoryIntegration, InventoryItem } from './InventoryIntegration.ts'
import './inventory.css'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

export type GodownStockRow = { item: InventoryItem; batch: string | null; batchId?: string; quantity: number }
const control = workspaceButton + ' bg-white enabled:cursor-pointer enabled:hover:bg-bg'
const field = workspaceField + ' w-full'

export type GodownTransferBatch = (input: Extract<ItemBatchMutation, { action: 'transfer' }>) => Promise<void>
const rowId = (row: GodownStockRow) => row.batchId ?? row.item.id

export function GodownManagementView({ inventory, scope, loadStock, transferBatch }: {
  transferBatch: GodownTransferBatch
  inventory: InventoryIntegration
  scope: string
  loadStock: (godownId: string, items: InventoryItem[]) => Promise<GodownStockRow[]>
}) {
  const [id, setId] = useState(MAIN_GODOWN)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [editor, setEditor] = useState<Godown | 'new'>()
  const [transfer, setTransfer] = useState<GodownStockRow[]>()
  const [archive, setArchive] = useState<{ godown: Godown; mutationId: string }>()
  const action = useUIAction()
  const locations = inventory.godowns.data ?? []
  const location = locations.find(row => row.id === id)
  const active = locations.filter(row => !row.archived)
  const items = (inventory.catalog.data?.items ?? []).filter(item => item.type !== 'service' && item.tracking.mode !== 'serial')
  const stock = useQuery({
    ...workspaceReadPolicy,
    queryKey: ['godown-stock', scope, id, items.map(item => [item.id, item.version, item.stockQtyMilli])],
    enabled: !!location && !!inventory.catalog.data,
    queryFn: () => loadStock(id, items),
    retry: false,
  })
  const term = search.trim().toLowerCase()
  const rows = (stock.data ?? []).filter(({ item }) => item.name.toLowerCase().includes(term) || item.sku?.toLowerCase().includes(term))
  const eligible = rows.filter(row => row.quantity > 0)
  const chosen = eligible.filter(row => selected.includes(rowId(row)))
  const mixedBatchSelection = chosen.length > 1 && chosen.some(row => row.batchId)
  const canSelect = inventory.canWrite && location && !location.archived && !stock.isError
  const canTransfer = canSelect && active.length > 1 && !stock.isFetching && chosen.length > 0 && chosen.length === selected.length && !mixedBatchSelection
  const transferRows = () => setTransfer(chosen)

  return <section className="godown-page flex min-h-0 flex-1 flex-col gap-3 overflow-hidden" aria-labelledby="godown-title">
    <WorkspaceHeader
      className="inventory-header"
      titleId="godown-title"
      title="Godown Management"
      actions={inventory.canWrite && <Button type="button" className={workspaceButton + ' cursor-pointer border-transparent bg-primary font-semibold text-white hover:bg-primary-hover'} onClick={() => setEditor('new')}>Create Godown</Button>}
    />
    <p className="rounded bg-amber-50 p-3 text-center">Serialized items are not shown here</p>
    {(inventory.catalog.error || inventory.godowns.error) && <AsyncError title="Could not load godown inventory." onRetry={() => { inventory.catalog.retry(); inventory.godowns.retry() }} />}
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-3">
      <FormSelect aria-label="Select godown" className={control + ' min-w-48'} value={id} onChange={event => { setId(event.target.value); setSelected([]) }}>
        <optgroup label="Active Godown">{active.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>
        {locations.some(row => row.archived) && <optgroup label="Archived Godowns">{locations.filter(row => row.archived).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>}
      </FormSelect>
      <LocalRecordSyncStatus entity="godown" id={id}/>
      {id === MAIN_GODOWN && <span className="rounded bg-primary/10 px-2 py-1 text-primary-deep">Main Godown</span>}
      {location && <div className="ml-auto flex gap-2">
        <IconButton type="button" className={control} aria-label="Edit godown" disabled={!inventory.canWrite || id === MAIN_GODOWN} title={id === MAIN_GODOWN ? 'Main Godown cannot be edited' : 'Edit godown'} onClick={() => setEditor(location)}><Pencil size={16} /></IconButton>
        <Button type="button" className={control + ' text-danger'} aria-label={location.archived ? 'Restore godown' : 'Archive godown'} disabled={!inventory.canWrite || id === MAIN_GODOWN} title={id === MAIN_GODOWN ? 'Main Godown cannot be archived' : location.archived ? 'Restore godown' : 'Archive godown'} onClick={() => setArchive({ godown: location, mutationId: uuidv7() })}>{location.archived ? 'Restore' : <Trash2 size={16} />}</Button>
      </div>}
    </div>
    <div className="flex flex-wrap justify-between gap-2">
      <label className={control}><Search size={16} aria-hidden="true" /><FormInput className="min-w-0 outline-none" placeholder="Search Item, Item Code" aria-label="Search item or item code" value={search} onChange={event => { setSearch(event.target.value); setSelected([]) }} /></label>
      <Button type="button" className={control + ' text-primary-deep'} disabled={!canTransfer} onClick={transferRows}><ArrowRightLeft size={16} />Transfer Stock</Button>
    </div>
    {selected.length > 0 && active.length < 2 && <p className="text-ink-muted">Create or restore another godown to transfer the selected stock.</p>}
    {mixedBatchSelection && <p className="text-ink-muted">Select one batch at a time to transfer batch stock.</p>}
    <div className="min-h-32 flex-1 overflow-auto rounded-lg border border-border">
      <WorkspaceTable
        embedded
        tableClassName="w-full min-w-[760px] text-left [&_td]:border-t [&_td]:border-border [&_td]:p-2.5 [&_th]:p-2.5"
        headClassName="sticky top-0 bg-surface-sunken"
        header={<tr>
          <th><FormInput type="checkbox" className="accent-primary" aria-label="Select all transferable stock" disabled={!canSelect || !eligible.length} checked={eligible.length > 0 && chosen.length === eligible.length} onChange={() => setSelected(chosen.length === eligible.length ? [] : eligible.map(rowId))} /></th>
          {['Item name', 'Item Code', 'Item Batch', 'Stock QTY', 'Stock Value', 'Selling Price', ...(inventory.canWrite ? ['Purchase Price'] : [])].map(label => <th key={label} scope="col">{label}</th>)}
        </tr>}
      >
        {rows.map(row => {
          const { item, batch, quantity } = row
          const key = rowId(row)
          return <tr key={key} className={selected.includes(key) ? 'bg-primary/5' : 'hover:bg-bg'}>
          <td><FormInput type="checkbox" className="accent-primary enabled:cursor-pointer" aria-label={'Select ' + item.name + (batch ? ' · ' + batch : '')} disabled={!canSelect || quantity <= 0} checked={selected.includes(key)} onChange={() => setSelected(current => current.includes(key) ? current.filter(value => value !== key) : [...current, key])} /></td>
          <td>{item.name}</td><td>{item.sku ?? '—'}</td><td>{batch ?? '—'}</td><td>{formatQty(quantity)} {item.unit}</td><td>—</td>
          <td>{formatINR(item.salePricePaise)}</td>{inventory.canWrite && <td>{formatINR(item.purchasePricePaise)}</td>}
        </tr>})}
        {stock.isSuccess && !rows.length && <tr><td colSpan={8}>No matching stock in this godown.</td></tr>}
      </WorkspaceTable>
      {(inventory.catalog.pending || inventory.godowns.pending || stock.isFetching) && !stock.data && <ContentSkeleton label="Loading godown stock" />}
      {(stock.isError || stock.isPaused) && <AsyncError title="Could not load stock for this godown." onRetry={() => { void stock.refetch() }} />}
    </div>
    {editor && <GodownEditor inventory={inventory} godown={editor === 'new' ? undefined : editor} onClose={() => setEditor(undefined)} />}
    {archive && <ConfirmationDialog title={archive.godown.archived ? 'Restore Godown?' : 'Archive Godown?'}
      description={archive.godown.archived ? 'Restore this godown for stock operations.' : 'All stock balances must be zero before archiving this godown.'}
      confirmLabel={archive.godown.archived ? 'Restore' : 'Archive'} pending={action.pending}
      onClose={() => { if (!action.pending) setArchive(undefined) }} onConfirm={() => { void action.run(async () => {
        await inventory.patchGodown(archive.godown.id, { mutationId: archive.mutationId, baseVersion: archive.godown.version, archived: !archive.godown.archived })
        setSelected([])
        setArchive(undefined)
      }, archive) }} />}
    {transfer && location && <GodownTransfer source={location} destinations={active.filter(row => row.id !== id)} rows={transfer} onClose={() => setTransfer(undefined)}
      onBatchSave={async input => {
        await transferBatch(input)
        setSelected([])
      }}
      onSave={async input => {
        await inventory.transfer(input)
        setSelected([])
      }} />}
  </section>
}

function GodownTransfer({ source, destinations, rows, onClose, onSave, onBatchSave }: {
  onBatchSave: GodownTransferBatch
  source: Godown; destinations: Godown[]; rows: GodownStockRow[]
  onClose: () => void; onSave: InventoryIntegration['transfer']
}) {
  const [destination, setDestination] = useState('')
  const [quantity, setQuantity] = useState('')
  const [today] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  const single = rows.length === 1 ? rows[0] : undefined
  const entered = parseScaledDecimal(quantity, 3)
  const valid = !!destination && rows.length <= 100 && (!single || (entered !== null && entered > 0 && entered <= single.quantity))
  return <InventoryForm title={single ? 'Transfer ' + single.item.name : 'Transfer Godown'} onClose={onClose} submitLabel="Transfer" submitDisabled={!valid}
    onSave={(form, mutationId) => {
      const input = { mutationId, date: form.get('date'), fromGodownId: source.id, toGodownId: destination }
      if (single?.batchId) {
        const batch = itemBatchMutationSchema.parse({ ...input, action: 'transfer', itemId: single.item.id, batchId: single.batchId, qtyMilli: entered })
        if (batch.action === 'transfer') return onBatchSave(batch)
      }
      return onSave(transferStockSchema.parse({
        ...input, lines: rows.map(row => ({ itemId: row.item.id, qtyMilli: single ? entered : row.quantity })),
      }))
    }}>
    <label className="col-span-full grid gap-1">Date<FormInput className={field} type="date" name="date" defaultValue={today} max={today} required /></label>
    <label className="col-span-full grid gap-1">Transfer From<FormInput className={field} readOnly value={source.name} />
      {single && <small>Current Stock: {formatQty(single.quantity)} {single.item.unit}</small>}
    </label>
    {single ? <label className="col-span-full grid gap-1">Set Quantity ({single.item.unit})<FormInput name="quantity" className={field} inputMode="decimal" placeholder="ex: 50" value={quantity} onChange={event => setQuantity(event.target.value)} required /></label>
      : <p className="col-span-full">{rows.length > 100 ? 'Select at most 100 items per transfer.' : `Transfer all available stock for ${rows.length} selected items.`}</p>}
    <label className="col-span-full grid gap-1">Transfer To<FormSelect className={field} name="destination" required value={destination} onChange={event => setDestination(event.target.value)}>
      <option value="">Select Godown</option>{destinations.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
    </FormSelect></label>
  </InventoryForm>
}
