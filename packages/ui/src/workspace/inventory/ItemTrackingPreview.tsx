import { WorkspaceDetailCard } from '../../components/WorkspaceDetailCard.tsx'
import { Button } from "../../components/Button.tsx";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { useState } from 'react'
import { ArrowDownUp, SquarePen, Trash2 } from 'lucide-react'
import { ConfirmationDialog } from '../../components/ConfirmationDialog.tsx'
import { BatchDialogPreview, TransferBatchPreview, type BatchRowPreview } from './BatchDialogPreview.tsx'
import { Modal } from '../../components/Modal.tsx'
import { Link } from 'react-router-dom'
import { formatINR, formatQty } from '@pos/domain'
import type { ItemBatchPreview } from './CreateItemPreview.tsx'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

export type SerialPreview = { number: string; created: string; reduced: boolean }

export function ItemTrackingPreview({ batch, serials, sale, purchase, quantity, unit, itemName, extraBatches, onSaveBatch, onDeleteBatch, onRenameSerial }: {
  batch: ItemBatchPreview | null
  serials: readonly SerialPreview[]
  sale: number
  purchase: number
  quantity: number
  unit: string
  itemName: string
  extraBatches: readonly BatchRowPreview[]
  onSaveBatch: (previous: string | null, row: BatchRowPreview) => void
  onDeleteBatch: (row: BatchRowPreview) => void
  onRenameSerial: (previous: string, next: string) => void
}) {
  const [batchEditor, setBatchEditor] = useState<BatchRowPreview | null>()
  const [transfer, setTransfer] = useState<string>()
  const [deleting, setDeleting] = useState<BatchRowPreview>()
  const [editing, setEditing] = useState<SerialPreview>()
  const [draft, setDraft] = useState('')
  const name = draft.trim()
  const duplicate = serials.some(serial => serial !== editing && serial.number.toLowerCase() === name.toLowerCase())
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const query = search.trim().toLowerCase()
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
  const base = batch && { ...batch, sale: batch.sale ?? sale, purchase: batch.purchase ?? purchase, quantity: quantity - extraBatches.reduce((sum, row) => sum + row.quantity, 0), created: batch.created ?? '', date: batch.date ?? '' }
  const rows = base ? [base, ...extraBatches] : []
  const visibleBatches = rows.filter(row => {
    const expired = !!row.expiryDate && row.expiryDate < today
    return row.number.toLowerCase().includes(query) && (filter === 'all' || (filter === 'expired' ? expired : !expired))
  })
  const visibleSerials = serials.filter(serial => serial.number.toLowerCase().includes(query) &&
    (filter === 'all' || serial.reduced === (filter === 'reduced')))
  const columns = batch
    ? ['Created at', 'Batch No.', 'Sales Price', 'Purchase Price', 'Stock', 'EXP Date', 'MFG Date', 'Actions']
    : ['Serial Number', 'Date Created', 'Invoice Number', 'Status', 'Actions']

  return <><WorkspaceDetailCard className="inventory-tracking">
    <header>
      <h3>{batch ? 'Batches' : 'Serial Numbers'}</h3>
      <FormInput aria-label={batch ? 'Search batch number' : 'Search serial number'} placeholder={batch ? 'Search batch no.' : 'Search serial no.'} value={search} onChange={event => setSearch(event.target.value)} />
      <FormSelect aria-label={batch ? 'Filter batches by expiry' : 'Filter serials by status'} value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="all">{batch ? 'Show All' : 'All'}</option>
        {batch ? <><option value="active">Not Expired</option><option value="expired">Expired</option></>
          : <><option value="available">Available</option><option value="reduced">Reduced</option></>}
      </FormSelect>
      {batch ? <Button type="button" className="workspace-record-button" onClick={() => setBatchEditor(null)}>Add New Batch</Button>
        : <Link className="workspace-record-button" to="/app/reports/show?report_type=imei%2Fserial%20no%20report">Report</Link>}
    </header>
    <div className="inventory-table-wrap">
      <WorkspaceTable embedded header={<tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr>}>
        {visibleBatches.map(row => <tr key={row.number}><td>{row.created || '—'}</td><td>{row.number}</td><td>{formatINR(row.sale)}</td><td>{formatINR(row.purchase)}</td><td>{formatQty(row.quantity)} {unit}</td><td>{row.expiryDate || '—'}</td><td>{row.manufacturingDate || '—'}</td>
          <td><ActionMenu label={'Actions for ' + row.number} title="Batch actions" menuWidth={184} actions={[
            { label: 'Edit Batch', icon: <SquarePen size={15} />, onClick: () => setBatchEditor(row) },
            { label: 'Transfer Batch', icon: <ArrowDownUp size={15} />, onClick: () => setTransfer(row.number) },
            { label: 'Delete Batch', icon: <Trash2 size={15} />, danger: true, onClick: () => setDeleting(row),
              disabledReason: row === base || row.quantity !== 0 ? 'Only added batches with zero stock can be deleted in this preview' : undefined },
          ]} /></td></tr>)}
        {!batch && visibleSerials.map(serial => <tr key={serial.number}><td>{serial.number}</td><td>{serial.created}</td><td>—</td><td>{serial.reduced ? 'Reduced' : 'Available'}</td>
          <td><ActionMenu label={'Actions for ' + serial.number} title="Serial number actions" menuWidth={176} actions={[
            { label: 'Edit Serial Number', icon: <SquarePen size={15} />, onClick: () => { setDraft(serial.number); setEditing(serial) } },
          ]} /></td></tr>)}
        {!(batch ? visibleBatches.length : visibleSerials.length) && <tr><td colSpan={columns.length}>No matching {batch ? 'batches' : 'serial numbers'}.</td></tr>}
      </WorkspaceTable>
    </div>
  </WorkspaceDetailCard>
  {batchEditor !== undefined && <BatchDialogPreview initial={batchEditor} unit={unit} numbers={rows.map(row => row.number)}
    onClose={() => setBatchEditor(undefined)} onSave={row => { onSaveBatch(batchEditor?.number ?? null, row); setBatchEditor(undefined) }} />}
  {transfer && <TransferBatchPreview title={itemName + ' (' + transfer + ')'} unit={unit} onClose={() => setTransfer(undefined)} />}
  {deleting && <ConfirmationDialog title={'Delete ' + deleting.number + '?'} description="This removes the batch from the preview."
    confirmLabel="Delete" onClose={() => setDeleting(undefined)} onConfirm={() => { onDeleteBatch(deleting); setDeleting(undefined) }} />}
  {editing && <Modal title="Edit Serial Number" className="party-shipping-dialog party-category-dialog" onClose={() => setEditing(undefined)}>
    <WorkspaceForm noValidate={false} onSubmit={() => {
      if (!name || duplicate || name === editing.number) return
      onRenameSerial(editing.number, name)
      setEditing(undefined)
    }}>
      <div className="party-category-body party-form-grid">
        <label className="party-form-field">Serial Number
          <FormInput autoFocus required maxLength={120} value={draft} aria-invalid={duplicate} onChange={event => setDraft(event.target.value)} />
          {duplicate && <small className="party-form-error" role="alert">This serial number already exists for this item.</small>}
        </label>
        <label className="party-form-field">Date Created<FormInput readOnly value={editing.created} /></label>
      </div>
      <footer className="party-dialog-footer party-settings-footer">
        <Button type="button" onClick={() => setEditing(undefined)}>Cancel</Button>
        <Button type="submit" className="party-dialog-save" disabled={!name || duplicate || name === editing.number}>Save</Button>
      </footer>
    </WorkspaceForm>
  </Modal>}
  </>
}
