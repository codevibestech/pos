import { Boxes, ClipboardList, Info, Layers, ReceiptText, ScanBarcode, Server, Trash2 } from 'lucide-react'
import { calendarDaySchema, createItemSchema, ITEM_MEASURING_UNITS, ITEM_SERIAL_MAX_LENGTH, MAIN_GODOWN, itemAlternativeUnitError, itemBatchMutationSchema, itemSerialNumberSchema, type ItemCustomFields } from '@pos/contracts'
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
import { FieldHint } from '../../components/FieldHint.tsx'
import { itemUnitLockHint, useItemUnitLock } from './useItemUnitLock.ts'
import '../parties/party-dialog.css'

const sectionIcons = { 'Basic Details': ClipboardList, 'Batch Details': Layers, 'IMEI/Serial No': ScanBarcode, 'Stock Details': Boxes, 'Pricing Details': ReceiptText, 'Custom Fields': Server }
const sections = ['Basic Details', 'Batch Details', 'IMEI/Serial No', 'Stock Details', 'Pricing Details', 'Custom Fields'] as const
const trackingConflict = 'Serialisation cannot be enabled with item batching. Either of these can be enabled.'
const savedOpeningStockHint = 'Opening stock for a saved item cannot be edited. Please use Adjust Stock instead.'
const serialDay = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())
const newSerial = (number = '') => ({ id: uuidv7(), number, created: serialDay(), reduced: false })

export type ItemBatchPreview = { number: string; expiryDate: string; manufacturingDate: string; sale?: number; purchase?: number; created?: string; date?: string; openingQuantity?: number }

export function CreateItemPreview({ categories, category, onCategoryChange, onEditCategory, onClose, onSettings, item, onSave, inventory, liveItem }: {
  categories: readonly string[]
  category: string
  onCategoryChange: (name: string) => void
  onEditCategory?: ((initial: string | null) => void) | undefined
  onClose: () => void
  onSettings: () => void
  item?: { name: string; code: string; quantity: number; unit: string; sale: number; purchase: number; batch: ItemBatchPreview | null; serials?: readonly SerialPreview[] | undefined } | undefined
  inventory?: InventoryIntegration | undefined
  liveItem?: InventoryItem | undefined
  onSave: (changes: { name: string; sale: number; purchase: number; batch: ItemBatchPreview | null }) => void
}) {
  const [section, setSection] = useState<(typeof sections)[number]>('Basic Details')
  const action = useUIAction()
  const [intent, setIntent] = useState(() => ({ id: uuidv7(), batchId: uuidv7(), batchMutationId: uuidv7(), item: liveItem }))
  const [saveAnother, setSaveAnother] = useState(false)
  const submitted = useRef<string | null>(null)
  const [hsn, setHsn] = useState(liveItem?.hsn ?? '')
  const [gst, setGst] = useState(() => formatScaledInteger(liveItem?.gstRateBp ?? 0, 2))
  const [thresholdOpen, setThresholdOpen] = useState(liveItem?.lowStockAtMilli != null)
  const [threshold, setThreshold] = useState(() => liveItem?.lowStockAtMilli == null ? '' : formatScaledInteger(liveItem.lowStockAtMilli, 3))
  const [unit, setUnit] = useState(item?.unit ?? 'PCS')
  const unitLocked = useItemUnitLock(liveItem, inventory?.readItemActivity)
  const units = unit && !ITEM_MEASURING_UNITS.some(option => option.id === unit) ? [...ITEM_MEASURING_UNITS, { id: unit, label: unit }] : ITEM_MEASURING_UNITS
  const measuringUnit = inventory && !unitLocked
    ? <div className="party-form-field"><SearchSelect label="Measuring Unit" placeholder="Search measuring units" options={units} value={unit} onChange={setUnit} clearOnSearch={false} /></div>
    : <FieldHint label="Measuring Unit" hint={unitLocked ? itemUnitLockHint : undefined}><label className="party-form-field"><span className="outlined-field-caption">Measuring Unit</span><input disabled value={units.find(option => option.id === item?.unit)?.label ?? item?.unit ?? 'Pieces (PCS)'} /></label></FieldHint>
  const [service, setService] = useState(liveItem?.type === 'service')
  const [sku, setSku] = useState(liveItem?.sku ?? '')
  const [online, setOnline] = useState(liveItem?.showInOnlineStore ?? false)
  const [description, setDescription] = useState(liveItem?.description ?? '')
  const [alternative, setAlternative] = useState(liveItem?.alternativeUnit?.unit ?? '')
  const [conversion, setConversion] = useState(() => liveItem?.alternativeUnit ? formatScaledInteger(liveItem.alternativeUnit.primaryQtyMilli, 3) : '')
  const [discountKind, setDiscountKind] = useState(liveItem?.salesDiscount?.kind ?? '')
  const [discount, setDiscount] = useState(() => {
    const saved = liveItem?.salesDiscount
    return saved ? formatScaledInteger(saved.kind === 'percent' ? saved.basisPoints : saved.amountPaise, 2) : ''
  })
  const [customFields, setCustomFields] = useState<ItemCustomFields>(liveItem?.customFields ?? [])
  const [batchOpening, setBatchOpening] = useState('')
  const [batchDate, setBatchDate] = useState('')
  const [batchGodown, setBatchGodown] = useState<string>(MAIN_GODOWN)
  const activeCategories = inventory?.categories?.data?.filter(row => !row.archived) ?? []
  const changeCustomField = (id: string, key: 'name' | 'value', value: string) =>
    setCustomFields(current => current.map(field => field.id === id ? { ...field, [key]: value } : field))

  const [name, setName] = useState(item?.name ?? '')
  const [sale, setSale] = useState(() => item ? formatScaledInteger(item.sale, 2) : inventory ? '0' : '')
  const [purchase, setPurchase] = useState(() => item ? formatScaledInteger(item.purchase, 2) : inventory ? '0' : '')
  const [batch, setBatch] = useState<ItemBatchPreview | null>(item?.batch ?? null)
  const [serialised, setSerialised] = useState(() => !item?.batch && Boolean(item?.serials))
  const [serials, setSerials] = useState(() => item?.serials?.map(row => ({ ...row, id: uuidv7() })) ?? [])
  const serialInputs = useRef(new Map<string, HTMLInputElement>())
  const [error, setError] = useState('')
  const nameSchema = createItemSchema.shape.name
  const trackingNeedsApi = !inventory && serialised && !item?.serials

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
      const alternativeUnit = !service && (alternative.trim() || conversion.trim())
        ? { unit: alternative, primaryQtyMilli: parseScaledDecimal(conversion, 3) } : null
      const discountAmount = parseScaledDecimal(discount, 2)
      const salesDiscount = discountKind === 'percent' ? { kind: 'percent', basisPoints: discountAmount }
        : discountKind === 'fixed' ? { kind: 'fixed', amountPaise: discountAmount } : null
      const tracking = intent.item?.tracking ?? (batch ? { mode: 'batch', batches: [] }
        : serialised ? { mode: 'serial', serials: serials.map(row => ({ id: row.id, number: row.number, openingGodownId: MAIN_GODOWN })) } : { mode: 'none' })
      const batchQty = batchOpening.trim() ? parseScaledDecimal(batchOpening, 3) : 0
      const batchSave = batch && !intent.item ? itemBatchMutationSchema.safeParse({
        action: 'save', itemId: intent.id, mutationId: intent.batchMutationId, baseVersion: 1,
        batch: { id: intent.batchId, number: batch.number, manufacturedOn: batch.manufacturingDate || null,
          expiresOn: batch.expiryDate || null, openingDate: batchDate || null,
          openingAllocations: batchQty ? [{ godownId: batchGodown, qtyMilli: batchQty }] : [] },
      }) : undefined
      if (batchSave && (!batchSave.success || batchQty === null)) {
        setSection('Batch Details')
        setError(!batchSave.success ? batchSave.error.issues[0]?.message ?? 'Check the batch details.' : 'Enter a valid opening stock quantity.')
        return
      }
      const parsed = createItemSchema.safeParse({ type: service ? 'service' : 'product', categoryId: category || null,
        sku: sku.trim() || null, description: description.trim() || null, showInOnlineStore: online,
        alternativeUnit, salesDiscount, tracking, customFields, image: intent.item?.image ?? null, id: intent.id, name: itemName.data, hsn: hsn.trim() || undefined, unit: (unitLocked ? intent.item?.unit ?? unit : unit).trim(), salePricePaise: salePaise, purchasePricePaise: purchasePaise, gstRateBp: parseScaledDecimal(gst, 2), cessRateBp: intent.item?.cessRateBp ?? 0, priceIsInclusive: Boolean(intent.item?.priceIsInclusive), lowStockAtMilli: !service && threshold.trim() ? parseScaledDecimal(threshold, 3) ?? Number.NaN : null })
      if (!parsed.success || !unit.trim()) {
        const issue = parsed.success ? undefined : parsed.error.issues[0]
        const field = issue?.path[0]
        setSection(field === 'tracking' && serialised ? 'IMEI/Serial No' : field === 'customFields' ? 'Custom Fields'
          : field === 'salesDiscount' ? 'Pricing Details' : field === 'alternativeUnit' || field === 'sku' || field === 'lowStockAtMilli' ? 'Stock Details' : 'Basic Details')
        setError(issue ? issue.path.join('.') + ': ' + issue.message : 'Enter a measuring unit.')
        return
      }
      const unitError = itemAlternativeUnitError(parsed.data.type, parsed.data.unit, parsed.data.alternativeUnit)
      if (unitError) { setSection('Stock Details'); setError(unitError); return }
      const batchRequest = batchSave?.success && batchSave.data.action === 'save' ? batchSave.data : undefined
      const snapshot = JSON.stringify([parsed.data, batchRequest])
      if (submitted.current !== null && submitted.current !== snapshot) { setError('Restore the previous values before retrying an uncertain save.'); return }
      if (action.pending) return
      setSaveAnother(another)
      void action.run(async () => {
        setError('')
        try {
          if (intent.item) {
            const { id: _id, hsn: code, tracking: _tracking, categoryId: nextCategory, ...values } = parsed.data
            await inventory.updateItem(intent.item.id, { ...values, ...(nextCategory === intent.item.categoryId ? {} : { categoryId: nextCategory }), ...(code !== (intent.item.hsn || undefined) ? { hsn: code ?? '' } : {}), baseVersion: intent.item.version })
          } else await inventory.createItem(parsed.data, batchRequest)
          if (another && !intent.item) {
            setIntent({ id: uuidv7(), batchId: uuidv7(), batchMutationId: uuidv7(), item: undefined })
            submitted.current = null
            setName(''); setHsn(''); setGst('0.00'); setUnit('PCS'); setSale('0'); setPurchase('0')
            setThreshold(''); setThresholdOpen(false); setSection('Basic Details')
            setService(false); onCategoryChange(''); setSku(''); setOnline(false); setDescription('')
            setAlternative(''); setConversion(''); setDiscountKind(''); setDiscount(''); setCustomFields([])
            setBatch(null); setSerialised(false); setSerials([]); setBatchOpening(''); setBatchDate(''); setBatchGodown(MAIN_GODOWN)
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
          <p className="mb-3 text-ink-muted">{inventory ? 'Store visibility and discounts are saved as item preferences. Serial setup does not post stock.' : item ? 'Preview. Changes apply to this Inventory session.' : 'Preview. Item saving is unavailable.'}</p>
          {error && <p className="party-form-error mb-2" role="alert">{error}</p>}
          <div hidden={section !== 'Basic Details'} className="party-form-card">
            <div className="party-form-grid">
              <PartyField label="Item Type" required><div className="party-type-options" role="radiogroup" aria-label="Item Type">
                <label>Product <input type="radio" name="item-type" disabled={!!item} checked={!service} onChange={() => setService(false)} /></label>
                <label>Service <input type="radio" name="item-type" disabled={!!item} checked={service} onChange={() => { setService(true); setBatch(null); setSerialised(false) }} /></label>
              </div></PartyField>
              <CategorySelect label="Category" itemCategories
                disabled={Boolean(inventory && !inventory.categories?.data)}
                categories={inventory ? activeCategories.map(row => row.name) : categories}
                value={inventory ? inventory.categories?.data?.find(row => row.id === category)?.name ?? (category ? 'Current category' : '') : category}
                onChange={name => onCategoryChange(inventory ? activeCategories.find(row => row.name === name)?.id ?? '' : name)}
                onEditCategory={onEditCategory} />
              <label className="party-form-field"><span className="outlined-field-caption">Item Name <em>*</em></span><input placeholder="Enter item name" maxLength={200} value={name} onChange={event => setName(event.target.value)} required /></label>
              <label className="inventory-item-toggle inventory-item-online-toggle">Show Item in Online Store <input type="checkbox" role="switch" disabled={!inventory} checked={online} onChange={event => setOnline(event.target.checked)} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Sales Price</span>
                <span className="party-input-group"><span>₹</span><input inputMode="decimal" placeholder="0.00" disabled={(!item && !inventory) || !!batch} value={sale} onChange={event => setSale(event.target.value)} /><span>{inventory && !intent.item?.priceIsInclusive ? 'Without Tax' : 'With Tax'}</span></span>
              </label>
              <label className="party-form-field"><span className="outlined-field-caption">GST Tax Rate</span>{inventory ? <input inputMode="decimal" aria-label="GST rate in percent" value={gst} onChange={event => setGst(event.target.value)} /> : <select disabled><option>None</option></select>}</label>
              {!batch && <>{measuringUnit}
              <FieldHint label="Opening Stock" hint={liveItem && !service ? savedOpeningStockHint : undefined}><label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><input disabled value={liveItem ? '—' : item ? formatQty(item.quantity) : ''} placeholder={service ? 'Unavailable for services' : 'Enter quantity'} /></label></FieldHint></>}
            </div>
          </div>
          <div hidden={section !== 'Basic Details'} className="inventory-item-tracking-options">
            <div className="party-form-grid">
              <label className="inventory-item-toggle">
                <span>Enable Batching <Info size={14} aria-label="Track stock by batch" /></span>
                <input type="checkbox" role="switch" title={serialised ? trackingConflict : undefined} disabled={service || serialised || !!item?.batch || !!liveItem} checked={!!batch || liveItem?.tracking.mode === "batch"} onChange={event => {
                  if (event.target.checked) {
                    setBatch({ number: 'Batch #1', expiryDate: '', manufacturingDate: '' })
                    setSection('Batch Details')
                  } else {
                    setBatch(null)
                  }
                  setError('')
                }} />
              </label>
              <label className="inventory-item-toggle"><span>Enable Serialisation <Info size={14} aria-label="Track individual units by serial number" /></span><input type="checkbox" role="switch" title={batch ? trackingConflict : undefined} disabled={service || !!batch || !!item?.serials || !!liveItem} checked={serialised || liveItem?.tracking.mode === "serial"} onChange={event => {
                setSerialised(event.target.checked)
                if (event.target.checked) {
                  if (!serials.length) setSerials([newSerial()])
                  setSection('IMEI/Serial No')
                }
                setError('')
              }} /></label>
              {(batch || serialised) && <small className="party-form-wide">{trackingConflict}</small>}
              {liveItem?.tracking.mode !== undefined && liveItem.tracking.mode !== 'none' && <small className="party-form-wide">Existing tracking records are preserved when saving this form.</small>}
            </div>
          </div>
          {batch && <div hidden={section !== 'Batch Details'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field"><span className="outlined-field-caption">Batch No. *</span><input required disabled={!batch} maxLength={100} value={batch?.number ?? ''} onChange={event => { if (batch) setBatch({ ...batch, number: event.target.value }) }} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Measuring Unit</span><input disabled value={item?.unit ?? unit} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><input inputMode="decimal" disabled={!inventory} value={batchOpening} onChange={event => setBatchOpening(event.target.value)} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">As of Date</span><input type="date" disabled={!inventory} value={batchDate} onChange={event => setBatchDate(event.target.value)} /></label>
              {inventory && <label className="party-form-field"><span className="outlined-field-caption">Opening Godown</span><select value={batchGodown} onChange={event => setBatchGodown(event.target.value)}>
                <option value={MAIN_GODOWN}>Main Godown</option>
                {inventory.godowns.data?.filter(row => row.id !== MAIN_GODOWN && !row.archived).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </select></label>}
              <label className="party-form-field"><span className="outlined-field-caption">Exp Date</span><input type="date" disabled={!batch} min={batch?.manufacturingDate || undefined} value={batch?.expiryDate ?? ''} onChange={event => { if (batch) setBatch({ ...batch, expiryDate: event.target.value }) }} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">MFG Date</span><input type="date" disabled={!batch} max={batch?.expiryDate || undefined} value={batch?.manufacturingDate ?? ''} onChange={event => { if (batch) setBatch({ ...batch, manufacturingDate: event.target.value }) }} /></label>
            </div>
          </div>}
          {serialised && <div hidden={section !== 'IMEI/Serial No'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><input readOnly value={new Set(serials.filter(row => itemSerialNumberSchema.safeParse(row.number).success).map(row => row.number.trim().toLowerCase())).size} /></label>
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
              <label className="party-form-field"><span className="outlined-field-caption">Item Code / SKU</span><input disabled={!inventory} maxLength={100} value={inventory ? sku : item?.code ?? ''} onChange={event => setSku(event.target.value)} placeholder="Enter code" /></label>
              <label className="party-form-field"><span className="outlined-field-caption">HSN Code</span><input disabled={!inventory} maxLength={8} value={hsn} onChange={event => setHsn(event.target.value)} placeholder="Enter HSN code" /></label>
              {measuringUnit}
              <label className="party-form-field"><span className="outlined-field-caption">Alternative Unit</span><input disabled={!inventory || service} maxLength={16} value={alternative} onChange={event => setAlternative(event.target.value)} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Primary units per alternative unit</span><input disabled={!inventory || service} inputMode="decimal" value={conversion} onChange={event => setConversion(event.target.value)} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Godown</span><select disabled><option>Main Godown</option></select></label>
              <FieldHint label="Opening Stock" hint={liveItem && !service ? savedOpeningStockHint : undefined}><label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><input disabled value={liveItem ? '—' : item ? formatQty(item.quantity) : ''} placeholder="Enter quantity" /></label></FieldHint>
              <label className="party-form-field"><span className="outlined-field-caption">As of Date</span><input disabled value="—" /></label>
              <button type="button" className="party-add-shipping" disabled>+ Add Stock to Another Godown</button>
              <button type="button" className="party-add-shipping party-form-wide" disabled={!inventory || service} aria-expanded={thresholdOpen} onClick={() => setThresholdOpen(true)}>+ Enable Low Stock Quantity Warning</button>
              {thresholdOpen && !service && <label className="party-form-field"><span className="outlined-field-caption">Low Stock Quantity</span><input inputMode="decimal" value={threshold} onChange={event => setThreshold(event.target.value)} /></label>}
              <label className="party-form-field party-form-wide"><span className="outlined-field-caption">Description</span><textarea disabled={!inventory} maxLength={2000} placeholder="Enter description" value={description} onChange={event => setDescription(event.target.value)} /></label>
              <p className="text-ink-muted">Item image upload is unavailable.</p>
            </div>
          </div>
          <div hidden={section !== 'Pricing Details'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field"><span className="outlined-field-caption">Sales Price</span><input inputMode="decimal" disabled={!item && !inventory} value={sale} onChange={event => setSale(event.target.value)} placeholder="₹ 0.00" /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Purchase Price</span><input inputMode="decimal" disabled={!item && !inventory} value={purchase} onChange={event => setPurchase(event.target.value)} placeholder="₹ 0.00" /></label>
              <label className="party-form-field"><span className="outlined-field-caption">GST Tax Rate</span>{inventory ? <input inputMode="decimal" value={gst} onChange={event => setGst(event.target.value)} /> : <select disabled><option>None</option></select>}</label>
              <label className="party-form-field"><span className="outlined-field-caption">Sales Discount Type</span><select disabled={!inventory} value={discountKind} onChange={event => {
                const value = event.target.value
                setDiscountKind(value === 'percent' || value === 'fixed' ? value : '')
              }}><option value="">No discount</option><option value="percent">Percentage</option><option value="fixed">Fixed amount</option></select></label>
              {discountKind && <label className="party-form-field"><span className="outlined-field-caption">{discountKind === 'percent' ? 'Discount (%)' : 'Discount (₹)'}</span><input inputMode="decimal" value={discount} onChange={event => setDiscount(event.target.value)} /></label>}
            </div>
          </div>
          {section === 'Custom Fields' && <div className="party-form-card">
            <p className="party-custom-note">Manage item custom fields in <button type="button" onClick={onSettings}>Item Settings</button></p>
            {inventory ? <div className="mt-4 space-y-3">
              {customFields.map(field => <div className="party-form-grid" key={field.id}>
                <label className="party-form-field"><span className="outlined-field-caption">Field Name</span><input maxLength={120} value={field.name} onChange={event => changeCustomField(field.id, 'name', event.target.value)} /></label>
                <label className="party-form-field"><span className="outlined-field-caption">Field Value</span><input maxLength={1000} value={field.value} onChange={event => changeCustomField(field.id, 'value', event.target.value)} /></label>
                <button type="button" onClick={() => setCustomFields(current => current.filter(row => row.id !== field.id))}>Remove field</button>
              </div>)}
              <button type="button" className="party-add-shipping" disabled={customFields.length >= 20} onClick={() => setCustomFields(current => [...current, { id: uuidv7(), name: '', value: '' }])}>+ Add Item Field</button>
            </div> : <p className="mt-4 text-ink-muted">No custom fields in this preview.</p>}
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
