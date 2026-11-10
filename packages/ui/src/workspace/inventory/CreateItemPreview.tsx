import { Boxes, ClipboardList, Info, Layers, ReceiptText, ScanBarcode, Server, Trash2 } from 'lucide-react'
import { calendarDaySchema, createItemSchema, ITEM_MEASURING_UNITS, ITEM_SERIAL_MAX_LENGTH, itemSerialNumberSchema } from '@pos/contracts'
import { formatQty, formatScaledInteger, parseScaledDecimal } from '@pos/domain'
import { useRef, useState } from 'react'
import { PartyField } from '../parties/PartyFields.tsx'
import { CategorySelect } from '../parties/PartyCategorySelect.tsx'
import { uuidv7 } from 'uuidv7'
import { PendingButton } from '../../components/AsyncState.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import type { InventoryIntegration, InventoryItem } from './InventoryIntegration.ts'
import { SearchSelect } from '../../components/SearchSelect.tsx'
import { Modal } from '../../components/Modal.tsx'
import type { SerialPreview } from './ItemTrackingPreview.tsx'
import '../parties/party-dialog.css'

const sectionIcons = { 'Basic Details': ClipboardList, 'Batch Details': Layers, 'IMEI/Serial No': ScanBarcode, 'Stock Details': Boxes, 'Pricing Details': ReceiptText, 'Custom Fields': Server }
const sections = ['Basic Details', 'Batch Details', 'IMEI/Serial No', 'Stock Details', 'Pricing Details', 'Custom Fields'] as const
const trackingConflict = 'Serialisation cannot be enabled with item batching. Either of these can be enabled.'
const serialDay = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())
const newSerial = (number = '') => ({ id: uuidv7(), number, created: serialDay(), reduced: false })

export type ItemBatchPreview = { number: string; expiryDate: string; manufacturingDate: string; sale?: number; purchase?: number; created?: string; date?: string; openingQuantity?: number }

export function CreateItemPreview({ categories, category, onCategoryChange, onEditCategory, onClose, onSettings, item, onSave, inventory, liveItem }: {
  categories: readonly string[]
  category: string
  onCategoryChange: (name: string) => void
  onEditCategory: (initial: string | null) => void
  onClose: () => void
  onSettings: () => void
  item?: { name: string; code: string; quantity: number; unit: string; sale: number; purchase: number; batch: ItemBatchPreview | null; serials?: readonly SerialPreview[] | undefined } | undefined
  inventory?: InventoryIntegration | undefined
  liveItem?: InventoryItem | undefined
  onSave: (changes: { name: string; sale: number; purchase: number; batch: ItemBatchPreview | null }) => void
}) {
  const [section, setSection] = useState<(typeof sections)[number]>('Basic Details')
  const action = useUIAction()
  const [intent, setIntent] = useState(() => ({ id: uuidv7(), item: liveItem }))
  const [saveAnother, setSaveAnother] = useState(false)
  const submitted = useRef<string | null>(null)
  const [hsn, setHsn] = useState(liveItem?.hsn ?? '')
  const [gst, setGst] = useState(() => formatScaledInteger(liveItem?.gstRateBp ?? 0, 2))
  const [thresholdOpen, setThresholdOpen] = useState(liveItem?.lowStockAtMilli != null)
  const [threshold, setThreshold] = useState(() => liveItem?.lowStockAtMilli == null ? '' : formatScaledInteger(liveItem.lowStockAtMilli, 3))
  const [unit, setUnit] = useState(item?.unit ?? 'PCS')
  const units = unit && !ITEM_MEASURING_UNITS.some(option => option.id === unit) ? [...ITEM_MEASURING_UNITS, { id: unit, label: unit }] : ITEM_MEASURING_UNITS
  const measuringUnit = inventory ? <div className="party-form-field"><SearchSelect label="Measuring Unit" placeholder="Search measuring units" options={units} value={unit} onChange={setUnit} clearOnSearch={false} /></div> : <label className="party-form-field"><span className="outlined-field-caption">Measuring Unit</span><select disabled><option>{item?.unit ?? 'Pieces (PCS)'}</option></select></label>
  const [service, setService] = useState(false)

  const [name, setName] = useState(item?.name ?? '')
  const [sale, setSale] = useState(() => item ? formatScaledInteger(item.sale, 2) : inventory ? '0' : '')
  const [purchase, setPurchase] = useState(() => item ? formatScaledInteger(item.purchase, 2) : inventory ? '0' : '')
  const [batch, setBatch] = useState<ItemBatchPreview | null>(item?.batch ?? null)
  const [serialised, setSerialised] = useState(() => !item?.batch && Boolean(item?.serials))
  const [serials, setSerials] = useState(() => item?.serials?.map(row => ({ ...row, id: uuidv7() })) ?? [])
  const serialInputs = useRef(new Map<string, HTMLInputElement>())
  const [error, setError] = useState('')
  const nameSchema = createItemSchema.shape.name
  const trackingNeedsApi = Boolean((inventory && batch) || (serialised && (inventory || !item?.serials)))

  function addSerial(scan = false) {
    const empty = scan ? serials.find(row => !row.number.trim()) : undefined
    const row = empty ?? newSerial()
    if (!empty) setSerials(current => [...current, row])
    requestAnimationFrame(() => serialInputs.current.get(row.id)?.focus())
  }

  function save(another = false) {
    if (trackingNeedsApi) return
    const itemName = nameSchema.safeParse(name.trim())
    const salePaise = parseScaledDecimal(sale, 2)
    const purchasePaise = parseScaledDecimal(purchase, 2)
    if (!itemName.success) {
      setSection('Basic Details')
      setError('Enter an item name between 1 and 200 characters.')
      return
    }
    if (salePaise === null || salePaise < 0 || purchasePaise === null || purchasePaise < 0) {
      setSection('Pricing Details')
      setError('Enter valid, non-negative sales and purchase prices.')
      return
    }
    if (batch) {
      const invalidDate = [batch.expiryDate, batch.manufacturingDate].some(date => date && !calendarDaySchema.safeParse(date).success)
      const reversedDates = batch.expiryDate && batch.manufacturingDate && batch.expiryDate < batch.manufacturingDate
      if (!batch.number.trim() || invalidDate || reversedDates) {
        setSection('Batch Details')
        setError(!batch.number.trim() ? 'Enter a batch number.' : 'Enter valid dates. Expiry must be on or after manufacturing.')
        return
      }
    }
    if (inventory) {
      const parsed = createItemSchema.safeParse({ id: intent.id, name: itemName.data, hsn: hsn.trim() || undefined, unit: unit.trim(), salePricePaise: salePaise, purchasePricePaise: purchasePaise, gstRateBp: parseScaledDecimal(gst, 2), cessRateBp: intent.item?.cessRateBp ?? 0, priceIsInclusive: Boolean(intent.item?.priceIsInclusive), lowStockAtMilli: threshold.trim() ? parseScaledDecimal(threshold, 3) ?? Number.NaN : null })
      if (!parsed.success || !unit.trim()) { setError('Check the measuring unit, HSN, GST rate and low stock quantity.'); return }
      const snapshot = JSON.stringify(parsed.data)
      if (submitted.current !== null && submitted.current !== snapshot) { setError('Restore the previous values before retrying an uncertain save.'); return }
      if (action.pending) return
      setSaveAnother(another)
      void action.run(async () => {
        setError('')
        try {
          if (intent.item) {
            const { id: _id, hsn: code, ...values } = parsed.data
            await inventory.updateItem(intent.item.id, { ...values, ...(code !== (intent.item.hsn || undefined) ? { hsn: code ?? '' } : {}), baseVersion: intent.item.version })
          } else await inventory.createItem(parsed.data)
          if (another && !intent.item) {
            setIntent({ id: uuidv7(), item: undefined })
            submitted.current = null
            setName(''); setHsn(''); setGst('0.00'); setUnit('PCS'); setSale('0'); setPurchase('0')
            setThreshold(''); setThresholdOpen(false); setSection('Basic Details')
          } else onClose()
          return true
        } catch (failure) {
          const status = failure instanceof Error && 'status' in failure ? failure.status : undefined
          if (typeof status !== 'number' || status >= 500) submitted.current = snapshot
          setError(failure instanceof Error ? failure.message : 'Could not save the item.')
          return false
        }
      }, intent)
      return
    }
    onSave({ name: itemName.data, sale: salePaise, purchase: purchasePaise, batch: batch && { ...batch, number: batch.number.trim() } })
  }

  return <Modal title={item ? 'Edit Item' : 'Create New Item'} className="party-create-dialog party-settings-dialog" onClose={() => { if (!action.pending) onClose() }}>
    <form inert={action.pending} className="party-create-form inventory-item-form" noValidate onSubmit={event => { event.preventDefault(); if (item || inventory?.canWrite) save() }}>
      <div className="party-dialog-layout">
        <nav className="party-section-nav" aria-label="Item details sections">
          {sections.filter(label => (label !== 'Batch Details' || batch) && (label !== 'IMEI/Serial No' || serialised)).map(label => <div key={label}>
            {label === 'Stock Details' && <h3>Advanced Details</h3>}
            <button type="button" aria-current={section === label ? 'step' : undefined} onClick={() => setSection(label)}>{(() => { const Icon = sectionIcons[label]; return <Icon size={17} /> })()}{label}{(label === 'Basic Details' || label === 'Batch Details' || label === 'IMEI/Serial No') && <em>*</em>}</button>
          </div>)}
        </nav>
        <div className="party-section-content">
          <p className="mb-3 text-ink-muted">{inventory ? 'Fields without API support stay visible and are disabled.' : item ? 'Preview. Changes apply to this Inventory session.' : 'Preview. Item saving is unavailable.'}</p>
          {error && <p className="party-form-error mb-2" role="alert">{error}</p>}
          <div hidden={section !== 'Basic Details'} className="party-form-card">
            <div className="party-form-grid">
              <PartyField label="Item Type" required><div className="party-type-options" role="radiogroup" aria-label="Item Type">
                <label>Product <input type="radio" name="item-type" disabled={!!item || !!inventory} checked={!service} onChange={() => setService(false)} /></label>
                <label>Service <input type="radio" name="item-type" disabled={!!item || !!inventory} checked={service} onChange={() => setService(true)} /></label>
              </div></PartyField>
              <CategorySelect disabled={!!inventory} label="Category" itemCategories categories={categories} value={category} onChange={onCategoryChange} onEditCategory={onEditCategory} />
              <label className="party-form-field"><span className="outlined-field-caption">Item Name <em>*</em></span><input placeholder="Enter item name" maxLength={200} value={name} onChange={event => setName(event.target.value)} required /></label>
              <label className="inventory-item-toggle inventory-item-online-toggle">Show Item in Online Store <input type="checkbox" role="switch" disabled /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Sales Price</span>
                <span className="party-input-group"><span>₹</span><input inputMode="decimal" placeholder="0.00" disabled={(!item && !inventory) || !!batch} value={sale} onChange={event => setSale(event.target.value)} /><span>{inventory && !intent.item?.priceIsInclusive ? 'Without Tax' : 'With Tax'}</span></span>
              </label>
              <label className="party-form-field"><span className="outlined-field-caption">GST Tax Rate</span>{inventory ? <input inputMode="decimal" aria-label="GST rate in percent" value={gst} onChange={event => setGst(event.target.value)} /> : <select disabled><option>None</option></select>}</label>
              {!batch && <>{measuringUnit}
              <label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><input disabled value={item ? formatQty(item.quantity) : ''} placeholder={service ? 'Unavailable for services' : 'Enter quantity'} /></label></>}
            </div>
          </div>
          <div hidden={section !== 'Basic Details'} className="inventory-item-tracking-options">
            <div className="party-form-grid">
              <label className="inventory-item-toggle">
                <span>Enable Batching <Info size={14} aria-label="Track stock by batch" /></span>
                <input type="checkbox" role="switch" title={serialised ? trackingConflict : undefined} disabled={serialised || !!item?.batch} checked={!!batch} onChange={event => {
                  if (event.target.checked) {
                    setBatch({ number: 'Batch #1', expiryDate: '', manufacturingDate: '' })
                    setSection('Batch Details')
                  } else {
                    setBatch(null)
                  }
                  setError('')
                }} />
              </label>
              <label className="inventory-item-toggle"><span>Enable Serialisation <Info size={14} aria-label="Track individual units by serial number" /></span><input type="checkbox" role="switch" title={batch ? trackingConflict : undefined} disabled={!!batch || !!item?.serials} checked={serialised} onChange={event => {
                setSerialised(event.target.checked)
                if (event.target.checked) {
                  if (!serials.length) setSerials([newSerial()])
                  setSection('IMEI/Serial No')
                }
                setError('')
              }} /></label>
              {(batch || serialised) && <small className="party-form-wide">{trackingConflict}</small>}
            </div>
          </div>
          {batch && <div hidden={section !== 'Batch Details'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field">Batch No. *<input required disabled={!batch} maxLength={120} value={batch?.number ?? ''} onChange={event => { if (batch) setBatch({ ...batch, number: event.target.value }) }} /></label>
              <label className="party-form-field">Measuring Unit<input disabled value={item?.unit ?? unit} /></label>
              <label className="party-form-field">Opening Stock<input disabled placeholder="Unavailable in preview" /></label>
              <label className="party-form-field">As of Date<input disabled placeholder="Unavailable in preview" /></label>
              <label className="party-form-field">Exp Date<input type="date" disabled={!batch} min={batch?.manufacturingDate || undefined} value={batch?.expiryDate ?? ''} onChange={event => { if (batch) setBatch({ ...batch, expiryDate: event.target.value }) }} /></label>
              <label className="party-form-field">MFG Date<input type="date" disabled={!batch} max={batch?.expiryDate || undefined} value={batch?.manufacturingDate ?? ''} onChange={event => { if (batch) setBatch({ ...batch, manufacturingDate: event.target.value }) }} /></label>
            </div>
          </div>}
          {serialised && <div hidden={section !== 'IMEI/Serial No'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field">Opening Stock<input readOnly value={new Set(serials.filter(row => itemSerialNumberSchema.safeParse(row.number).success).map(row => row.number.trim().toLowerCase())).size} /></label>
              {measuringUnit}
              <p className="party-form-note party-form-wide"><Info size={16} /> You can copy Serial Numbers from Excel or Google Sheets and paste here.</p>
              <div className="inventory-table-wrap party-form-wide inventory-serial-entry">
                <table><thead><tr><th scope="col">IMEI/Serial No</th><th scope="col">Date Created</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>{serials.map((row, index) => {
                    const value = row.number.trim()
                    const invalid = !!row.number && !itemSerialNumberSchema.safeParse(row.number).success
                    const duplicate = !!value && serials.some(other => other.id !== row.id && other.number.trim().toLowerCase() === value.toLowerCase())
                    return <tr key={row.id}><td><input aria-label={`Serial number ${index + 1}`} aria-invalid={invalid || duplicate} value={row.number} readOnly={!!item?.serials}
                      ref={element => { if (element) serialInputs.current.set(row.id, element); else serialInputs.current.delete(row.id) }}
                      onChange={event => { const number = event.target.value; setSerials(current => current.map(entry => entry.id === row.id ? { ...entry, number } : entry)) }}
                      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!item?.serials) addSerial(true) } }}
                      onPaste={event => {
                        const values = event.clipboardData.getData('text').split(/[\r\n\t]+/).map(entry => entry.trim()).filter(Boolean)
                        if (values.length < 2 || item?.serials) return
                        event.preventDefault()
                        setSerials(current => current.flatMap(entry => entry.id === row.id ? [{ ...entry, number: values[0]! }, ...values.slice(1).map(newSerial)] : [entry]))
                      }} />{(invalid || duplicate) && <small className="party-form-error" role="alert">{invalid ? `Serial number length must be between 1 and ${ITEM_SERIAL_MAX_LENGTH}.` : 'This serial number already exists.'}</small>}</td>
                      <td>{row.created}</td><td><button type="button" disabled={!!item?.serials} aria-label={`Remove serial number ${index + 1}`} onClick={() => setSerials(current => current.filter(entry => entry.id !== row.id))}><Trash2 size={16} /></button></td></tr>
                  })}</tbody>
                </table>
                <div className="inventory-actions"><button type="button" disabled={!!item?.serials} onClick={() => addSerial()}>+ Add New Serial Number</button><button type="button" disabled={!!item?.serials} onClick={() => addSerial(true)}><ScanBarcode size={16} /> Scan Serial No</button></div>
              </div>
            </div>
          </div>}
          <div hidden={section !== 'Stock Details'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field">Item Code<input disabled value={inventory ? '' : item?.code ?? ''} placeholder="Enter code" /></label>
              <label className="party-form-field">HSN Code<input disabled={!inventory} maxLength={8} value={hsn} onChange={event => setHsn(event.target.value)} placeholder="Enter HSN code" /></label>
              {measuringUnit}
              <button type="button" className="party-add-shipping" disabled>+ Alternative Unit</button>
              <label className="party-form-field">Godown<select disabled><option>Main Godown</option></select></label>
              <label className="party-form-field">Opening Stock<input disabled value={item ? formatQty(item.quantity) : ''} placeholder="Enter quantity" /></label>
              <label className="party-form-field">As of Date<input type="date" disabled /></label>
              <button type="button" className="party-add-shipping" disabled>+ Add Stock to Another Godown</button>
              <button type="button" className="party-add-shipping party-form-wide" disabled={!inventory} aria-expanded={thresholdOpen} onClick={() => setThresholdOpen(true)}>+ Enable Low Stock Quantity Warning</button>
              {thresholdOpen && <label className="party-form-field">Low Stock Quantity<input inputMode="decimal" value={threshold} onChange={event => setThreshold(event.target.value)} /></label>}
              <label className="party-form-field party-form-wide">Description<textarea disabled placeholder="Enter description" /></label>
              <p className="text-ink-muted">Item image upload is unavailable in this preview.</p>
            </div>
          </div>
          <div hidden={section !== 'Pricing Details'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field">Sales Price<input inputMode="decimal" disabled={!item && !inventory} value={sale} onChange={event => setSale(event.target.value)} placeholder="₹ 0.00" /></label>
              <label className="party-form-field">Purchase Price<input inputMode="decimal" disabled={!item && !inventory} value={purchase} onChange={event => setPurchase(event.target.value)} placeholder="₹ 0.00" /></label>
              <label className="party-form-field">GST Tax Rate{inventory ? <input inputMode="decimal" value={gst} onChange={event => setGst(event.target.value)} /> : <select disabled><option>None</option></select>}</label>
              <label className="party-form-field">Discount on Sales Price<input disabled placeholder="0%" /></label>
            </div>
          </div>
          {section === 'Custom Fields' && <div className="party-form-card">
            <p className="party-custom-note">Manage item custom fields in <button type="button" onClick={onSettings}>Item Settings</button></p>
            <p className="mt-4 text-ink-muted">No custom fields in this preview.</p>
          </div>}
        </div>
      </div>
      <footer className="party-dialog-footer">
        <button type="button" onClick={onClose}>Cancel</button>
        {trackingNeedsApi && <small>Saving item tracking requires API support.</small>}
        <div>{!item && <PendingButton type="button" pending={action.pending && saveAnother} disabled={!inventory?.canWrite || action.pending || trackingNeedsApi} onClick={() => save(true)}>Save &amp; New</PendingButton>}<PendingButton type="submit" pending={action.pending && !saveAnother} disabled={(inventory ? !inventory.canWrite : !item) || action.pending || trackingNeedsApi} className="party-dialog-save">Save Item</PendingButton></div>
      </footer>
    </form>
  </Modal>
}
