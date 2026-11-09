import { useRef, useState, type ReactNode } from 'react'
import { uuidv7 } from 'uuidv7'
import {
  adjustStockSchema, createGodownSchema, createItemSchema, MAIN_GODOWN, openingStockSchema,
  patchGodownSchema, transferStockSchema, type Godown,
} from '@pos/contracts'
import { formatScaledInteger, parseScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { PendingButton } from '../../components/AsyncState.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { PartyInput } from '../parties/PartyFields.tsx'
import type { InventoryIntegration, InventoryItem } from './InventoryIntegration.ts'

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim()
const amount = (form: FormData, name: string, scale: number) => parseScaledDecimal(text(form, name), scale)
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
class InventoryInputError extends Error {}

function InventoryForm({ title, onClose, onSave, children }: {
  title: string; onClose: () => void; onSave: (form: FormData, id: string) => Promise<void>; children: ReactNode
}) {
  const [id] = useState(uuidv7)
  const action = useUIAction()
  const intent = useRef({})
  const attempted = useRef<string | null>(null)
  const [error, setError] = useState('')
  return <Modal title={title} className="party-shipping-dialog inventory-live-dialog" onClose={() => { if (!action.pending) onClose() }}>
    <form onSubmit={event => {
      event.preventDefault()
      const values = new FormData(event.currentTarget)
      const snapshot = JSON.stringify([...values])
      void action.run(async () => {
        if (attempted.current !== null && attempted.current !== snapshot) {
          setError('The previous result is uncertain. Restore the original values and retry before changing this request.')
          return false
        }
        setError('')
        try {
          await onSave(values, id)
          onClose()
          return true
        } catch (failure) {
          if (failure instanceof Error && failure.name === 'ZodError') {
            const issues = (failure as Error & { issues: { message: string }[] }).issues
            setError(issues[0]?.message ?? 'Check the form values.')
          } else if (failure instanceof InventoryInputError) {
            setError(failure.message)
          } else {
            const status = failure instanceof Error && 'status' in failure ? failure.status : undefined
            if (typeof status !== 'number' || status >= 500) attempted.current = snapshot
            setError(failure instanceof Error ? failure.message : 'Could not confirm the change. Try again.')
          }
          return false
        }
      }, intent.current)
    }}>
      <fieldset className="inventory-live-fields" disabled={action.pending}>{children}</fieldset>
      {error && <p className="party-form-error inventory-live-error" role="alert">{error}</p>}
      <footer className="party-dialog-footer">
        <button type="button" disabled={action.pending} onClick={onClose}>Cancel</button>
        <PendingButton pending={action.pending} type="submit" className="party-dialog-save">Save</PendingButton>
      </footer>
    </form>
  </Modal>
}

export function ItemEditor({ inventory, item, onClose }: { inventory: InventoryIntegration; item?: InventoryItem | undefined; onClose: () => void }) {
  const [lockUnit] = useState(() => Boolean(inventory.history.data?.movements.length))
  const decimal = (value: number | undefined, scale = 2) => formatScaledInteger(value ?? 0, scale)
  return <InventoryForm title={item ? 'Edit Item' : 'Create Item'} onClose={onClose} onSave={async (form, id) => {
    const input = createItemSchema.parse({
      id, name: text(form, 'name'), hsn: text(form, 'hsn') || undefined, unit: text(form, 'unit'),
      salePricePaise: amount(form, 'sale', 2), purchasePricePaise: amount(form, 'purchase', 2),
      gstRateBp: amount(form, 'gst', 2), cessRateBp: amount(form, 'cess', 2),
      priceIsInclusive: form.has('inclusive'),
      lowStockAtMilli: text(form, 'low') ? amount(form, 'low', 3) ?? Number.NaN : null,
    })
    if (!input.unit) throw new InventoryInputError('Enter a primary unit.')
    if (!item) return inventory.createItem(input)
    const { id: _id, hsn, ...changes } = input
    return inventory.updateItem(item.id, {
      ...changes, ...(hsn !== (item.hsn || undefined) ? { hsn: hsn ?? '' } : {}), baseVersion: item.version,
    })
  }}>
    <PartyInput label="Item Name" name="name" required maxLength={200} defaultValue={item?.name ?? ''} />
    <PartyInput label="Primary Unit" name="unit" required maxLength={16} readOnly={lockUnit} defaultValue={item?.unit ?? 'PCS'} />
    <PartyInput label="HSN" name="hsn" maxLength={8} defaultValue={item?.hsn ?? ''} />
    <PartyInput label="Selling Price" name="sale" required inputMode="decimal" defaultValue={decimal(item?.salePricePaise)} />
    <PartyInput label="Purchase Price" name="purchase" required inputMode="decimal" defaultValue={decimal(item?.purchasePricePaise)} />
    <PartyInput label="GST %" name="gst" required inputMode="decimal" defaultValue={decimal(item?.gstRateBp)} />
    <PartyInput label="Cess %" name="cess" required inputMode="decimal" defaultValue={decimal(item?.cessRateBp)} />
    <PartyInput label="Low Stock Threshold" name="low" inputMode="decimal" defaultValue={item?.lowStockAtMilli == null ? '' : decimal(item.lowStockAtMilli, 3)} />
    <label><input type="checkbox" name="inclusive" defaultChecked={Boolean(item?.priceIsInclusive)} /> Prices include tax</label>
  </InventoryForm>
}

export function GodownEditor({ inventory, godown, onClose }: { inventory: InventoryIntegration; godown?: Godown | undefined; onClose: () => void }) {
  return <InventoryForm title={godown ? 'Edit Godown' : 'Create Godown'} onClose={onClose} onSave={(form, mutationId) => {
    const fields = { mutationId, name: text(form, 'name'), address: text(form, 'address') || null }
    return godown ? inventory.patchGodown(godown.id, patchGodownSchema.parse({ ...fields, baseVersion: godown.version })) : inventory.createGodown(createGodownSchema.parse(fields))
  }}>
    <PartyInput label="Godown Name" name="name" required maxLength={120} defaultValue={godown?.name ?? ''} />
    <PartyInput label="Address" name="address" maxLength={500} defaultValue={godown?.address ?? ''} />
  </InventoryForm>
}

export type StockAction = 'Opening Stock' | 'Adjust Stock' | 'Transfer Stock'

export function StockEditor({ inventory, item, mode, onClose }: { inventory: InventoryIntegration; item: InventoryItem; mode: StockAction; onClose: () => void }) {
  const locations = inventory.godowns.data?.filter(location => !location.archived) ?? []
  const options = locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)
  const [today] = useState(day)
  return <InventoryForm title={mode} onClose={onClose} onSave={(form, mutationId) => {
    const date = text(form, 'date')
    const qtyMilli = amount(form, 'quantity', 3)
    if (qtyMilli === null || qtyMilli <= 0) throw new InventoryInputError('Enter a positive quantity.')
    if (date > today) throw new InventoryInputError('Choose today or an earlier date.')
    const shared = { mutationId, date, note: text(form, 'note') }
    const godownId = text(form, 'godown')
    if (mode === 'Transfer Stock') return inventory.transfer(transferStockSchema.parse({ ...shared, fromGodownId: godownId, toGodownId: text(form, 'destination'), lines: [{ itemId: item.id, qtyMilli }] }))
    const input = { ...shared, itemId: item.id, godownId, qtyMilli }
    if (mode === 'Opening Stock') return inventory.openingStock(openingStockSchema.parse(input))
    return inventory.adjustStock(adjustStockSchema.parse({ ...input, qtyMilli: text(form, 'direction') === 'reduce' ? -qtyMilli : qtyMilli }))
  }}>
    <p>{item.name}</p>
    <label className="party-form-field">{mode === 'Transfer Stock' ? 'From Godown' : 'Godown'}<select name="godown" required defaultValue={MAIN_GODOWN}>{options}</select></label>
    {mode === 'Transfer Stock' && <label className="party-form-field">To Godown<select name="destination" required defaultValue=""><option value="">Select a godown</option>{options}</select></label>}
    {mode === 'Adjust Stock' && <label className="party-form-field">Adjustment<select name="direction"><option value="add">Add stock</option><option value="reduce">Reduce stock</option></select></label>}
    <PartyInput label={`Quantity (${item.unit})`} name="quantity" required inputMode="decimal" />
    <PartyInput label="Effective Date" name="date" type="date" required defaultValue={today} max={today} />
    <PartyInput label="Note" name="note" maxLength={1000} />
  </InventoryForm>
}
