import { Button } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { uuidv7 } from 'uuidv7'
import {
  adjustStockSchema, createGodownSchema, createItemSchema, MAIN_GODOWN, openingStockSchema,
  patchGodownSchema, transferStockSchema, itemBatchMutationSchema, PARTY_STATE_OPTIONS, pincodeSchema, type Godown,
} from '@pos/contracts'
import { formatScaledInteger, parseScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { PendingButton } from '../../components/AsyncState.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { PartyInput } from '../parties/PartyFields.tsx'
import { itemSettingsQueryKey, type InventoryIntegration, type InventoryItem } from './InventoryIntegration.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { FieldHint } from '../../components/FieldHint.tsx'
import { itemUnitLockHint, useItemUnitLock } from './useItemUnitLock.ts'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim()
const amount = (form: FormData, name: string, scale: number) => parseScaledDecimal(text(form, name), scale)
const day = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
class InventoryInputError extends Error {}
export { text as inventoryFormText, day as inventoryFormDay, InventoryInputError }

export function InventoryForm({ title, onClose, onSave, children, submitLabel = 'Save', submitDisabled = false, fieldsClassName = '' }: {
  title: string; onClose: () => void; onSave: (form: FormData, id: string) => Promise<void>; children: ReactNode
  submitLabel?: string; submitDisabled?: boolean; fieldsClassName?: string
}) {
  const [id] = useState(uuidv7)
  const action = useUIAction()
  const intent = useRef({})
  const attempted = useRef<string | null>(null)
  const [error, setError] = useState('')
  return <Modal title={title} className="party-shipping-dialog inventory-live-dialog" onClose={() => { if (!action.pending) onClose() }}>
    <WorkspaceForm noValidate={false} onSubmit={event => {
      if (submitDisabled) return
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
      <fieldset className={`inventory-live-fields ${fieldsClassName}`} disabled={action.pending}>{children}</fieldset>
      {error && <p className="party-form-error inventory-live-error" role="alert">{error}</p>}
      <footer className="party-dialog-footer">
        <Button type="button" disabled={action.pending} onClick={onClose}>Cancel</Button>
        <PendingButton pending={action.pending} disabled={submitDisabled} type="submit" className="party-dialog-save">{submitLabel}</PendingButton>
      </footer>
    </WorkspaceForm>
  </Modal>
}

export function ItemEditor({ inventory, item, onClose }: { inventory: InventoryIntegration; item?: InventoryItem | undefined; onClose: () => void }) {
  const lockUnit = useItemUnitLock(item, inventory.readItemActivity)
  const settings = inventory.itemSettings
  const { data } = useQuery({
    ...workspaceReadPolicy,
    queryKey: itemSettingsQueryKey(settings?.scope),
    queryFn: () => settings!.load(),
    enabled: Boolean(settings && item?.type !== 'service'),
  })
  const showMrp = item?.type !== 'service' && data?.values.mrpEnabled === true
  const decimal = (value: number | undefined, scale = 2) => formatScaledInteger(value ?? 0, scale)
  return <InventoryForm title={item ? 'Edit Item' : 'Create Item'} onClose={onClose} onSave={async (form, id) => {
    const input = createItemSchema.parse({
      id, name: text(form, 'name'), hsn: text(form, 'hsn') || undefined, unit: text(form, 'unit'),
      salePricePaise: amount(form, 'sale', 2), purchasePricePaise: amount(form, 'purchase', 2),
      gstRateBp: amount(form, 'gst', 2), cessRateBp: amount(form, 'cess', 2),
      salePriceIncludesTax: form.has('saleInclusive'),
      purchasePriceIncludesTax: form.has('purchaseInclusive'),
      ...(showMrp && { mrpPaise: text(form, 'mrp') ? amount(form, 'mrp', 2) ?? Number.NaN : null }),
      lowStockAtMilli: text(form, 'low') ? amount(form, 'low', 3) ?? Number.NaN : null,
    })
    if (!input.unit) throw new InventoryInputError('Enter a primary unit.')
    if (!item) return inventory.createItem(input)
    const { id: _id, priceIsInclusive: _legacyTax, hsn, type: _type, categoryId: _category, sku: _sku, tracking: _tracking,
      alternativeUnit: _alternative, salesDiscount: _discount, image: _image, description: _description,
      customFields: _customFields, showInOnlineStore: _online, ...changes } = input
    return inventory.updateItem(item.id, {
      ...changes, ...(hsn !== (item.hsn || undefined) ? { hsn: hsn ?? '' } : {}), baseVersion: item.version,
    })
  }}>
    <PartyInput label="Item Name" name="name" required maxLength={200} defaultValue={item?.name ?? ''} />
    <FieldHint label="Primary Unit" hint={lockUnit ? itemUnitLockHint : undefined}><PartyInput label="Primary Unit" name="unit" required maxLength={16} readOnly={lockUnit} defaultValue={item?.unit ?? 'PCS'} /></FieldHint>
    <PartyInput label="HSN" name="hsn" maxLength={8} defaultValue={item?.hsn ?? ''} />
    <PartyInput label="Selling Price" name="sale" required inputMode="decimal" defaultValue={decimal(item?.salePricePaise)} />
    <PartyInput label="Purchase Price" name="purchase" required inputMode="decimal" defaultValue={decimal(item?.purchasePricePaise)} />
    <PartyInput label="GST %" name="gst" required inputMode="decimal" defaultValue={decimal(item?.gstRateBp)} />
    <PartyInput label="Cess %" name="cess" required inputMode="decimal" defaultValue={decimal(item?.cessRateBp)} />
    <PartyInput label="Low Stock Threshold" name="low" inputMode="decimal" defaultValue={item?.lowStockAtMilli == null ? '' : decimal(item.lowStockAtMilli, 3)} />
    <label><FormInput type="checkbox" name="saleInclusive" defaultChecked={item?.salePriceIncludesTax ?? Boolean(item?.priceIsInclusive)} /> Sales price includes tax</label>
    <label><FormInput type="checkbox" name="purchaseInclusive" defaultChecked={item?.purchasePriceIncludesTax ?? Boolean(item?.priceIsInclusive)} /> Purchase price includes tax</label>
    {showMrp && <PartyInput label="MRP" name="mrp" inputMode="decimal" defaultValue={item?.mrpPaise == null ? '' : decimal(item.mrpPaise)} />}
  </InventoryForm>
}

export function BatchConversionEditor({ item, inventory, onClose }: {
  item: InventoryItem; inventory: InventoryIntegration; onClose: () => void
}) {
  const [batchId] = useState(uuidv7)
  return <InventoryForm title="Convert Stock to Batch" submitLabel="Convert" onClose={onClose}
    onSave={async (form, mutationId) => {
      const input = itemBatchMutationSchema.parse({
        action: 'convert', itemId: item.id, mutationId, baseVersion: item.version,
        date: text(form, 'date'),
        batch: { id: batchId, number: text(form, 'number') },
      })
      if (input.action === 'convert') await inventory.convertToBatch!(input)
    }}>
    <p className="col-span-full">The current stock at each godown will move into one batch at the same godown. Batch tracking cannot be turned off after conversion.</p>
    <PartyInput name="number" label="Batch Number" required maxLength={100} />
    <PartyInput name="date" label="Conversion Date" type="date" required defaultValue={day()} />
  </InventoryForm>
}

export function GodownEditor({ inventory, godown, onClose }: { inventory: InventoryIntegration; godown?: Godown | undefined; onClose: () => void }) {
  const saved = godown?.address ?? ''
  const structured = /^Street: ?(.*)\nCity: ?([^\n]*)\nState: ?([^\n]*)\nPincode: ?([^\n]*)$/s.exec(saved)
  return <InventoryForm title={godown ? 'Edit Godown' : 'Add Godown'} fieldsClassName="godown-editor-fields" onClose={onClose} onSave={(form, mutationId) => {
    const street = text(form, 'address')
    const city = text(form, 'city')
    const state = text(form, 'state')
    const pincode = text(form, 'pincode')
    if (pincode && !pincodeSchema.safeParse(pincode).success) throw new InventoryInputError('Enter a valid six-digit pincode.')
    const address = city || state || pincode ? `Street: ${street}\nCity: ${city}\nState: ${state}\nPincode: ${pincode}` : street
    const fields = { mutationId, name: text(form, 'name'), address: address || null }
    return godown ? inventory.patchGodown(godown.id, patchGodownSchema.parse({ ...fields, baseVersion: godown.version })) : inventory.createGodown(createGodownSchema.parse(fields))
  }}>
    <div className="col-span-full"><PartyInput label="Godown Name" name="name" required maxLength={120} defaultValue={godown?.name ?? ''} /></div>
    <label className="party-form-field col-span-full"><span className="outlined-field-caption">Street Address</span><FormTextarea name="address" rows={3} maxLength={500} placeholder="Enter Street Address" defaultValue={structured?.[1] ?? saved} /></label>
    <label className="party-form-field"><span className="outlined-field-caption">State</span><FormSelect name="state" defaultValue={structured?.[3] ?? ''}><option value="">Select State</option>{PARTY_STATE_OPTIONS.map(state => <option key={state.id}>{state.label}</option>)}</FormSelect></label>
    <PartyInput label="Pincode" name="pincode" inputMode="numeric" maxLength={6} defaultValue={structured?.[4] ?? ''} />
    <div className="col-span-full"><PartyInput label="City" name="city" maxLength={100} defaultValue={structured?.[2] ?? ''} /></div>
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
    <p className="inventory-stock-item party-form-wide">{item.name}</p>
    <label className="party-form-field"><span className="outlined-field-caption">{mode === 'Transfer Stock' ? 'From Godown' : 'Godown'}</span><FormSelect name="godown" required defaultValue={MAIN_GODOWN}>{options}</FormSelect></label>
    {mode === 'Transfer Stock' && <label className="party-form-field"><span className="outlined-field-caption">To Godown</span><FormSelect name="destination" required defaultValue=""><option value="">Select a godown</option>{options}</FormSelect></label>}
    {mode === 'Adjust Stock' && <label className="party-form-field"><span className="outlined-field-caption">Adjustment</span><FormSelect name="direction"><option value="add">Add stock</option><option value="reduce">Reduce stock</option></FormSelect></label>}
    <PartyInput label={`Quantity (${item.unit})`} name="quantity" required inputMode="decimal" />
    <PartyInput label="Effective Date" name="date" type="date" required defaultValue={today} max={today} />
    <PartyInput label="Note" name="note" maxLength={1000} />
  </InventoryForm>
}
