import { WorkspaceDetailCard } from '../../components/WorkspaceDetailCard.tsx'
import { ActionMenu } from '../../components/ActionMenu.tsx'
import { Archive, ArrowDownUp, SquarePen } from 'lucide-react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { itemBatchMutationSchema, type Godown } from '@pos/contracts'
import { formatINR, formatQty, formatScaledInteger, parseExactScaledDecimal } from '@pos/domain'
import { uuidv7 } from 'uuidv7'
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx'
import { Button } from '../../components/Button.tsx'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { InventoryForm, InventoryInputError, inventoryFormDay, inventoryFormText } from './InventoryEditors.tsx'
import type { InventoryIntegration, InventoryItem, ItemManagement } from './InventoryIntegration.ts'

type Batch = Awaited<ReturnType<ItemManagement['listBatches']>>['batches'][number]
type BatchAction = { kind: 'add' } | { kind: 'edit' | 'transfer' | 'archive'; batch: Batch }

export function ItemBatchesPanel({ item, inventory, management }: {
  item: InventoryItem; inventory: InventoryIntegration; management: ItemManagement
}) {
  const [filter, setFilter] = useState('active')
  const [search, setSearch] = useState('')
  const [action, setAction] = useState<{ target: BatchAction; version: number }>()
  const read = useQuery({ ...workspaceReadPolicy, queryKey: [...management.catalogKey, 'batches', item.id],
    queryFn: () => management.listBatches({ itemId: item.id, status: 'all' }) })
  const today = inventoryFormDay()
  const godowns = inventory.godowns.data ?? []
  const locations = godowns.filter(row => !row.archived)
  const names = new Map(godowns.map(row => [row.id, row.name]))
  const batches = read.data?.batches.filter(row => row.number.toLowerCase().includes(search.trim().toLowerCase()) &&
    (filter === 'archived' ? !!row.archivedAt : !row.archivedAt && (filter !== 'expired' || (row.expiresOn !== null && row.expiresOn < today)))) ?? []
  const write = inventory.canWrite && !!read.data && !read.isError && !read.isPaused
  const open = (target: BatchAction) => {
    if (write && read.data) setAction({ target, version: read.data.itemVersion })
  }
  const price = (value: number | null, inclusive: boolean) => value === null ? '—' : `${formatINR(value)} · ${inclusive ? 'With Tax' : 'Without Tax'}`
  const columns = ['Batch No.', 'Sales Price', 'Purchase Price', 'Mfg Date', 'Expiry Date', 'Godown Stock', 'Actions']

  return <WorkspaceDetailCard className="inventory-tracking" label="Item batches">
    <header>
      <h3>Batches</h3>
      <FormInput aria-label="Search batch number" placeholder="Search batch number" maxLength={100} value={search} onChange={event => setSearch(event.target.value)} />
      <FormSelect aria-label="Filter batches" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="active">Active</option><option value="expired">Expired</option><option value="archived">Archived</option>
      </FormSelect>
      {inventory.canWrite && <Button className="workspace-record-button" disabled={!write || !locations.length} onClick={() => open({ kind: 'add' })}>Add New Batch</Button>}
    </header>
    {(read.isError || read.isPaused) && <AsyncError title="Could not load batches." onRetry={() => { void read.refetch() }} />}
    {read.isPending && !read.isPaused && <ContentSkeleton label="Loading batches" cards={1} />}
    {read.data && <WorkspaceTable label="Batch stock by godown" className="inventory-table-wrap" header={<TableHeaderRow columns={columns} />}>
      {batches.map(batch => <tr key={batch.id}>
        <td>{batch.number}</td><td>{price(batch.salePricePaise, batch.salePriceIncludesTax)}</td><td>{price(batch.purchasePricePaise, batch.purchasePriceIncludesTax)}</td>
        <td>{batch.manufacturedOn ?? '—'}</td><td>{batch.expiresOn ?? '—'}</td>
        <td><strong>{formatQty(batch.totalQtyMilli)} {item.unit}</strong>{batch.balances.map(row =>
          <small className="block" key={row.godownId}>{names.get(row.godownId) ?? 'Unknown godown'} · {formatQty(row.qtyMilli)} {item.unit}</small>)}</td>
        <td>{write && !batch.archivedAt && <ActionMenu label={'Actions for ' + batch.number} title="Batch actions" menuWidth={182} actions={[
          { label: 'Edit Batch', icon: <SquarePen size={15} />, onClick: () => open({ kind: 'edit', batch }) },
          { label: 'Transfer Batch', icon: <ArrowDownUp size={15} />, onClick: () => open({ kind: 'transfer', batch }),
            disabledReason: locations.length < 2 ? 'Create a second active godown to transfer batch stock.'
              : !batch.balances.some(row => row.qtyMilli > 0 && locations.some(location => row.godownId === location.id))
                ? 'This batch has no stock in an active godown.' : undefined },
          { label: 'Archive Batch', icon: <Archive size={15} />, danger: true, onClick: () => open({ kind: 'archive', batch }) },
        ]} />}</td>
      </tr>)}
      {!batches.length && <tr><td colSpan={columns.length}>No matching batches.</td></tr>}
    </WorkspaceTable>}
    {action && <BatchCommand item={item} target={action.target} version={action.version} locations={locations}
      save={management.mutateBatch} onClose={() => setAction(undefined)} />}
  </WorkspaceDetailCard>
}

function BatchCommand({ item, target, version, locations, save, onClose }: {
  item: InventoryItem; target: BatchAction; version: number; locations: readonly Godown[]
  save: ItemManagement['mutateBatch']; onClose: () => void
}) {
  const batch = 'batch' in target ? target.batch : undefined
  const [newId] = useState(uuidv7)
  const [today] = useState(inventoryFormDay)
  const text = inventoryFormText
  const title = { add: 'Create New Batch', edit: 'Edit Batch', transfer: 'Transfer Batch', archive: 'Archive Batch' }[target.kind]

  if ((target.kind === 'archive' || target.kind === 'transfer') && batch) {
    const transferring = target.kind === 'transfer'
    const hasStock = batch.balances.some(row => row.qtyMilli !== 0)
    return <InventoryForm title={title} submitLabel={transferring ? 'Transfer' : 'Archive'} onClose={onClose} onSave={async (form, mutationId) => {
      const date = text(form, 'date')
      if (date > today) throw new InventoryInputError('Choose today or an earlier date.')
      const common = { itemId: item.id, batchId: batch.id, mutationId, date, note: text(form, 'note') }
      const writeOffStock = form.has('writeOff')
      if (!transferring && hasStock && !writeOffStock) throw new InventoryInputError('Confirm the stock write-off to archive this batch.')
      const fromGodownId = text(form, 'from')
      const toGodownId = text(form, 'to')
      const qtyMilli = parseExactScaledDecimal(text(form, 'qty'), 3)
      if (transferring && (qtyMilli === null || qtyMilli <= 0 || qtyMilli > (batch.balances.find(row => row.godownId === fromGodownId)?.qtyMilli ?? 0)))
        throw new InventoryInputError('Enter a positive quantity within the source godown stock.')
      await save(itemBatchMutationSchema.parse(transferring
        ? { ...common, action: 'transfer', fromGodownId, toGodownId, qtyMilli }
        : { ...common, action: 'archive', baseVersion: version, writeOffStock }))
    }}>
      <p className="col-span-full">{batch.number}</p>
      {transferring ? <>
        <BatchGodownField label="Transfer From" name="from" rows={locations.filter(location => batch.balances.some(row => row.godownId === location.id && row.qtyMilli > 0))} />
        <BatchGodownField label="Transfer To" name="to" rows={locations} />
        <BatchField label={`Quantity (${item.unit})`} name="qty" inputMode="decimal" />
      </> : <>
        <p className="col-span-full">Archived batches retain their stock history. Batches used in invoices or stock conversion cannot be archived.</p>
        {hasStock && <label className="col-span-full flex items-center gap-2"><FormInput type="checkbox" name="writeOff" /> Write off the remaining stock at every godown</label>}
      </>}
      <BatchField label="Date" name="date" type="date" defaultValue={today} />
      <label className="party-form-field col-span-full">Remarks<FormTextarea name="note" maxLength={1000} /></label>
    </InventoryForm>
  }

  return <InventoryForm title={title} onClose={onClose} onSave={async (form, mutationId) => {
    const openingDate = batch ? batch.openingDate : text(form, 'openingDate') || null
    const qtyMilli = parseExactScaledDecimal(text(form, 'openingQty') || '0', 3)
    if (!batch && (qtyMilli === null || qtyMilli < 0)) throw new InventoryInputError('Enter a valid opening stock quantity.')
    if (!batch && openingDate && openingDate > today) throw new InventoryInputError('Opening stock date cannot be in the future.')
    const manufacturedOn = text(form, 'manufacturedOn') || null
    const expiresOn = text(form, 'expiresOn') || null
    if (manufacturedOn && expiresOn && manufacturedOn > expiresOn) throw new InventoryInputError('Expiry cannot precede manufacturing.')
    const parsePrice = (key: string) => {
      const raw = text(form, key)
      if (!raw) return null
      const price = parseExactScaledDecimal(raw, 2)
      if (price === null || price < 0) throw new InventoryInputError('Enter a valid price with up to two decimal places.')
      return price
    }
    await save(itemBatchMutationSchema.parse({ action: 'save', itemId: item.id, mutationId, baseVersion: version, batch: {
      id: batch?.id ?? newId, number: text(form, 'number'), manufacturedOn, expiresOn,
      salePricePaise: parsePrice('sale'), purchasePricePaise: parsePrice('purchase'),
      salePriceIncludesTax: form.has('saleTax'), purchasePriceIncludesTax: form.has('purchaseTax'), openingDate,
      openingAllocations: batch?.openingAllocations ?? (qtyMilli ? [{ godownId: text(form, 'openingGodown'), qtyMilli }] : []),
    } }))
  }}>
    <BatchField label="Batch Number" name="number" defaultValue={batch?.number} maxLength={100} />
    <BatchField label="Manufacturing Date" name="manufacturedOn" type="date" defaultValue={batch?.manufacturedOn ?? ''} />
    <BatchField label="Expiry Date" name="expiresOn" type="date" defaultValue={batch?.expiresOn ?? ''} />
    <BatchField label="Batch Sales Price" name="sale" inputMode="decimal" defaultValue={batch?.salePricePaise == null ? '' : formatScaledInteger(batch.salePricePaise, 2)} />
    <label className="flex items-center gap-2"><FormInput type="checkbox" name="saleTax" defaultChecked={batch?.salePriceIncludesTax ?? true} /> Sales price includes tax</label>
    <BatchField label="Batch Purchase Price" name="purchase" inputMode="decimal" defaultValue={batch?.purchasePricePaise == null ? '' : formatScaledInteger(batch.purchasePricePaise, 2)} />
    <label className="flex items-center gap-2"><FormInput type="checkbox" name="purchaseTax" defaultChecked={batch?.purchasePriceIncludesTax ?? true} /> Purchase price includes tax</label>
    {!batch && <>
      <BatchGodownField label="Opening Godown" name="openingGodown" rows={locations} />
      <BatchField label={`Opening Stock (${item.unit})`} name="openingQty" inputMode="decimal" />
      <BatchField label="Opening Date" name="openingDate" type="date" defaultValue={today} />
    </>}
  </InventoryForm>
}

function BatchField({ label, ...props }: React.ComponentProps<typeof FormInput> & { label: string }) {
  return <label className="party-form-field">{label}<FormInput {...props} /></label>
}

export function BatchGodownField({ label, name, rows }: { label: string; name: string; rows: readonly Godown[] }) {
  return <label className="party-form-field">{label}<FormSelect name={name} defaultValue={rows.length === 1 ? rows[0]?.id : ''}>
    <option value="">Select a godown</option>{rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
  </FormSelect></label>
}
