import { WorkspaceDetailCard } from '../../components/WorkspaceDetailCard.tsx'
import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { itemSerialOpeningSchema, itemTrackingSchema } from '@pos/contracts'
import { uuidv7 } from 'uuidv7'
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx'
import { Button } from '../../components/Button.tsx'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'
import { TableHeaderRow, WorkspaceTable } from '../../components/WorkspaceTable.tsx'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { InventoryForm, InventoryInputError, inventoryFormDay, inventoryFormText } from './InventoryEditors.tsx'
import type { InventoryIntegration, InventoryItem, ItemManagement } from './InventoryIntegration.ts'

type Serial = Awaited<ReturnType<ItemManagement['listSerials']>>['serials'][number]
const statusLabels: Record<Serial['status'], string> = { unposted: 'Opening stock pending', available: 'Available', out: 'Out of stock' }
type SerialAction = { serialIds: string[] } | { editing: Serial | null; rows: Serial[]; version: number }

export function ItemSerialsPanel({ item, inventory, management }: {
  item: InventoryItem; inventory: InventoryIntegration; management: ItemManagement
}) {
  const [selected, setSelected] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [action, setAction] = useState<SerialAction>()
  const read = useQuery({ ...workspaceReadPolicy, queryKey: [...management.catalogKey, 'serials', item.id], queryFn: () => management.listSerials({ itemId: item.id }) })
  const rows = read.data?.serials ?? []
  const writer = inventory.canWrite && !!read.data && !read.isError && !read.isPaused
  const readyToWrite = writer && !read.isFetching
  const godowns = inventory.godowns.data ?? []
  const names = new Map(godowns.map(row => [row.id, row.name]))
  const chosen = rows.filter(row => row.status === 'unposted' && selected.includes(row.id)).map(row => row.id)
  const visible = rows.filter(row => (filter === 'all' || row.status === filter) && row.number.toLowerCase().includes(search.trim().toLowerCase()))
  const canRename = writer && rows.every(row => row.status === 'unposted')
  const columns = [...(writer ? ['Select'] : []), 'Serial Number / IMEI', 'Status', 'Current Godown', 'Opening Godown', ...(canRename ? ['Actions'] : [])]
  const today = inventoryFormDay()

  return <WorkspaceDetailCard className="inventory-tracking" label="Serial numbers">
    <header>
      <h3>Serial Numbers / IMEI</h3>
      <FormInput aria-label="Search serial number" placeholder="Search serial number" value={search} maxLength={100} onChange={event => setSearch(event.target.value)} />
      <FormSelect aria-label="Filter serials by status" value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">All statuses</option>{Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
      </FormSelect>
      {writer && <>
        <Button className="workspace-record-button" disabled={!readyToWrite || !godowns.some(row => !row.archived)} onClick={() => setAction({ editing: null, rows, version: item.version })}>Add Serial Numbers</Button>
        <Button className="workspace-record-button" disabled={!readyToWrite || !chosen.length} onClick={() => setAction({ serialIds: chosen })}>Post Opening Stock{chosen.length ? ` (${chosen.length})` : ''}</Button>
      </>}
    </header>
    {(read.isError || read.isPaused) && <AsyncError title="Could not load serial numbers." onRetry={() => { void read.refetch() }} />}
    {read.isPending && !read.isPaused && <ContentSkeleton label="Loading serial numbers" cards={1} />}
    {read.data && <WorkspaceTable label="Serial numbers and stock" className="inventory-table-wrap" header={<TableHeaderRow columns={columns} />}>
      {visible.map(row => <tr key={row.id}>
        {writer && <td><FormInput type="checkbox" aria-label={`Select serial ${row.number}`} disabled={row.status !== 'unposted'} checked={chosen.includes(row.id)}
          onChange={event => setSelected(current => event.target.checked ? [...current, row.id] : current.filter(id => id !== row.id))} /></td>}
        <td>{row.number}</td><td>{statusLabels[row.status]}</td><td>{row.godownId ? names.get(row.godownId) ?? 'Unknown godown' : '—'}</td><td>{names.get(row.openingGodownId) ?? 'Unknown godown'}</td>
        {canRename && <td><Button className="workspace-record-button" disabled={!readyToWrite} onClick={() => setAction({ editing: row, rows, version: item.version })}>Edit Serial</Button></td>}
      </tr>)}
      {!visible.length && <tr><td colSpan={columns.length}>No matching serial numbers.</td></tr>}
    </WorkspaceTable>}
    {action && ('serialIds' in action ? <InventoryForm title="Post Serial Opening Stock" submitLabel="Post Stock" onClose={() => setAction(undefined)}
      onSave={async (form, mutationId) => {
        const date = inventoryFormText(form, 'date')
        if (date > today) throw new InventoryInputError('Opening stock date cannot be in the future.')
        await management.postSerialOpening(itemSerialOpeningSchema.parse({ mutationId, itemId: item.id, date, serialIds: action.serialIds }))
        setSelected([])
      }}>
      <p className="col-span-full">Post one {item.unit} per selected serial to its saved opening godown. Selected serials: {action.serialIds.length}.</p>
      <label className="party-form-field">Opening Date<FormInput type="date" name="date" max={today} defaultValue={today} /></label>
    </InventoryForm> : <SerialSetup action={action} inventory={inventory} item={item} onClose={() => setAction(undefined)} />)}
  </WorkspaceDetailCard>
}

function SerialSetup({ action, inventory, item, onClose }: {
  action: Extract<SerialAction, { editing: Serial | null }>; inventory: InventoryIntegration; item: InventoryItem; onClose: () => void
}) {
  const generated = useRef(new Map<string, string>())
  const { editing, rows, version } = action
  const godowns = (inventory.godowns.data ?? []).filter(row => !row.archived)
  return <InventoryForm title={editing ? 'Edit Serial Number' : 'Add Serial Numbers'} onClose={onClose}
    onSave={async (form, mutationId) => {
      const text = inventoryFormText(form, 'numbers')
      if (!text) throw new InventoryInputError('Enter at least one serial number.')
      const existing = rows.map(row => ({ id: row.id, number: row.id === editing?.id ? text : row.number, openingGodownId: row.openingGodownId }))
      const newRows = editing ? [] : text.split(/[\n\r\t]+/).map(value => value.trim()).filter(Boolean).map(number => {
        const id = generated.current.get(number) ?? uuidv7()
        generated.current.set(number, id)
        return { id, number, openingGodownId: inventoryFormText(form, 'godown') }
      })
      await inventory.updateItem(item.id, { mutationId, baseVersion: version, tracking: itemTrackingSchema.parse({ mode: 'serial', serials: [...existing, ...newRows] }) })
    }}>
    {editing ? <label className="party-form-field col-span-full">Serial Number / IMEI<FormInput name="numbers" defaultValue={editing.number} maxLength={25} /></label> : <>
      <label className="party-form-field col-span-full">Serial Numbers / IMEI<FormTextarea name="numbers" rows={4} maxLength={13000} placeholder="One serial per line" /></label>
      <label className="party-form-field">Opening Godown<FormSelect name="godown" defaultValue={godowns.length === 1 ? godowns[0]?.id : ''}>
        <option value="">Select a godown</option>{godowns.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </FormSelect></label>
    </>}
  </InventoryForm>
}
