import { Button, IconButton } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { Boxes, CloudUpload, ExternalLink, Search, ClipboardList, Info, Layers, ReceiptText, ScanBarcode, Server, Trash2 } from 'lucide-react'
import { barcodeCodeSchema, calendarDaySchema, createItemSchema, ITEM_MEASURING_UNITS, ITEM_GST_RATE_PRESETS_BP, ITEM_SERIAL_MAX_LENGTH, MAIN_GODOWN, itemAlternativeUnitError, itemBatchMutationSchema, itemSerialNumberSchema, openingStockSchema, type ItemCustomFields, type OpeningStockRequest } from '@pos/contracts'
import { formatQty, formatScaledInteger, parseScaledDecimal } from '@pos/domain'
import { useId, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { PartyField } from '../parties/PartyFields.tsx'
import { CategorySelect } from '../parties/PartyCategorySelect.tsx'
import { uuidv7 } from 'uuidv7'
import { AsyncError, ContentSkeleton, PendingButton } from '../../components/AsyncState.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { itemSettingsQueryKey, type InventoryIntegration, type InventoryItem } from './InventoryIntegration.ts'
import { SearchSelect } from '../../components/SearchSelect.tsx'
import { Modal } from '../../components/Modal.tsx'
import type { SerialPreview } from './ItemTrackingPreview.tsx'
import { HsnFinder } from './HsnFinder.tsx'
import { ViewBarcodePreview } from './ViewBarcodePreview.tsx'
import { generateItemBarcodeCode } from './barcodeCode.ts'
import { FieldHint } from '../../components/FieldHint.tsx'
import { stockAdjustmentBlockReason } from './StockAdjustmentAction.tsx'
import { itemUnitLockHint, useItemUnitLock } from './useItemUnitLock.ts'
import { workspaceReadPolicy } from '../readPolicy.ts'
import '../parties/party-dialog.css'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'

const sectionIcons = { 'Basic Details': ClipboardList, 'Batch Details': Layers, 'IMEI/Serial No': ScanBarcode, 'Stock Details': Boxes, 'Pricing Details': ReceiptText, 'Custom Fields': Server }
const sections = ['Basic Details', 'Batch Details', 'IMEI/Serial No', 'Stock Details', 'Pricing Details', 'Custom Fields'] as const
const trackingConflict = 'Serialisation cannot be enabled with item batching. Either of these can be enabled.'
const lowStockHint = 'Enable low stock quantity warning to receive alerts when inventory levels are running low.'
const savedOpeningStockHint = 'Opening stock for a saved item cannot be edited.'
const newOpeningStockHint = 'Go to Stock Details to add opening stock to multiple godowns.'
const serialDay = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }).format(new Date())
const openingDay = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date())
const newOpeningRow = (godownId: string, date: string) => ({ mutationId: uuidv7(), godownId, date, quantity: '' })
const newSerial = (number = '') => ({ id: uuidv7(), number, created: serialDay(), reduced: false })

export type ItemBatchPreview = { number: string; expiryDate: string; manufacturingDate: string; sale?: number; purchase?: number; created?: string; date?: string; openingQuantity?: number }

export function CreateItemPreview({ categories, category, onCategoryChange, onEditCategory, onClose, onSettings, item, onSave, inventory, liveItem, businessName, printHref }: {
  businessName: string
  printHref?: string | undefined
  categories: readonly string[]
  category: string
  onCategoryChange: (name: string) => void
  onEditCategory?: ((initial: string | null) => void) | undefined
  onClose: () => void
  onSettings?: () => void
  item?: { name: string; code: string; quantity: number; unit: string; sale: number; purchase: number; batch: ItemBatchPreview | null; serials?: readonly SerialPreview[] | undefined } | undefined
  inventory?: InventoryIntegration | undefined
  liveItem?: InventoryItem | undefined
  onSave: (changes: { name: string; sale: number; purchase: number; batch: ItemBatchPreview | null }) => void
}) {
  const [section, setSection] = useState<(typeof sections)[number]>('Basic Details')
  const fieldId = useId()
  const action = useUIAction()
  const [intent, setIntent] = useState(() => ({ id: uuidv7(), batchId: uuidv7(), batchMutationId: uuidv7(), item: liveItem }))
  const [saveAnother, setSaveAnother] = useState(false)
  const submitted = useRef<string | null>(null)
  const [hsn, setHsn] = useState(liveItem?.hsn ?? '')
  const [hsnFinderOpen, setHsnFinderOpen] = useState(false)
  const [gstRateBp, setGstRateBp] = useState(liveItem?.gstRateBp ?? 0)
  const savedGstRateBp = liveItem?.gstRateBp ?? 0
  const gstRates: readonly number[] = ITEM_GST_RATE_PRESETS_BP
  const gstOptions = (gstRates.includes(savedGstRateBp) ? gstRates : [...gstRates, savedGstRateBp].sort((a, b) => a - b))
    .map(rate => ({ id: String(rate), label: rate === 0 ? 'None' : 'GST @ ' + formatScaledInteger(rate, 2).replace(/\.?0+$/, '') + '%' }))
  const gstPicker = (stackedLabel = false) => inventory ? <div className="party-form-field"><SearchSelect label="GST Tax Rate (%)" placeholder="Search GST rates"
    stackedLabel={stackedLabel} options={gstOptions} value={String(gstRateBp)} onChange={id => setGstRateBp(Number(id))} clearOnSearch={false} menuHeight={280} /></div>
    : <label className="party-form-field"><span className="outlined-field-caption">GST Tax Rate (%)</span><FormSelect disabled><option>None</option></FormSelect></label>
  const [thresholdOpen, setThresholdOpen] = useState(liveItem?.lowStockAtMilli != null)
  const [threshold, setThreshold] = useState(() => liveItem?.lowStockAtMilli == null ? '' : formatQty(liveItem.lowStockAtMilli))
  const [unit, setUnit] = useState(item?.unit ?? 'PCS')
  const unitLocked = useItemUnitLock(liveItem, inventory?.readItemActivity)
  const typeLocked = !!item && (!liveItem || unitLocked || liveItem.tracking.mode !== "none")
  const units = unit && !ITEM_MEASURING_UNITS.some(option => option.id === unit) ? [...ITEM_MEASURING_UNITS, { id: unit, label: unit }] : ITEM_MEASURING_UNITS
  const measuringUnit = inventory && !unitLocked
    ? <div className="party-form-field"><SearchSelect label="Measuring Unit" placeholder="Search measuring units" options={units} value={unit} onChange={setUnit} clearOnSearch={false} /></div>
    : <FieldHint label="Measuring Unit" hint={unitLocked ? itemUnitLockHint : undefined}><label className="party-form-field"><span className="outlined-field-caption">Measuring Unit</span><span className="search-select-anchor relative"><Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" /><FormInput disabled value={units.find(option => option.id === item?.unit)?.label ?? item?.unit ?? 'Pieces (PCS)'} /></span></label></FieldHint>
  const [service, setService] = useState(liveItem?.type === 'service')
  const [sku, setSku] = useState(liveItem?.sku ?? '')
  const [barcodeOpen, setBarcodeOpen] = useState(false)
  const barcodeCode = (item ? inventory ? liveItem?.sku ?? '' : item.code : sku).trim()
  const canViewBarcode = barcodeCodeSchema.safeParse(barcodeCode).success
  const [online, setOnline] = useState(liveItem?.showInOnlineStore ?? false)
  const [description, setDescription] = useState(liveItem?.description ?? '')
  const [hasImagePlaceholder, setHasImagePlaceholder] = useState(liveItem?.image?.kind === 'placeholder')
  const [alternative, setAlternative] = useState(liveItem?.alternativeUnit?.unit ?? '')
  const [alternativeOpen, setAlternativeOpen] = useState(Boolean(liveItem?.alternativeUnit))
  const alternativeOptions = (alternative && !units.some(option => option.id === alternative) ? [...units, { id: alternative, label: alternative }] : units).filter(option => option.id !== unit || option.id === alternative)
  const [conversion, setConversion] = useState(() => liveItem?.alternativeUnit ? formatScaledInteger(liveItem.alternativeUnit.primaryQtyMilli, 3) : '')
  const [discountKind, setDiscountKind] = useState(liveItem?.salesDiscount?.kind ?? 'percent')
  const [salePriceIncludesTax, setSalePriceIncludesTax] = useState(liveItem?.salePriceIncludesTax ?? Boolean(liveItem?.priceIsInclusive))
  const [purchasePriceIncludesTax, setPurchasePriceIncludesTax] = useState(liveItem?.purchasePriceIncludesTax ?? Boolean(liveItem?.priceIsInclusive))
  const [mrp, setMrp] = useState(liveItem?.mrpPaise == null ? '' : formatScaledInteger(liveItem.mrpPaise, 2))
  const taxModeSelect = (label: string, includesTax: boolean, change: (value: boolean) => void) =>
    <FormSelect aria-label={label} value={includesTax ? 'with' : 'without'} onChange={event => change(event.target.value === 'with')}>
      <option value="with">With Tax</option><option value="without">Without Tax</option>
    </FormSelect>
  const saleTaxMode = taxModeSelect('Sales price tax mode', salePriceIncludesTax, setSalePriceIncludesTax)
  const [discount, setDiscount] = useState(() => {
    const saved = liveItem?.salesDiscount
    return saved ? formatScaledInteger(saved.kind === 'percent' ? saved.basisPoints : saved.amountPaise, 2) : ''
  })
  const [customFields, setCustomFields] = useState<ItemCustomFields>(liveItem?.customFields ?? [])
  const today = openingDay()
  const [openingRows, setOpeningRows] = useState(() => [newOpeningRow(MAIN_GODOWN, today)])
  const activeGodowns = [
    { id: MAIN_GODOWN, name: 'Main Godown' },
    ...(inventory?.godowns.data ?? []).filter(row => row.id !== MAIN_GODOWN && !row.archived),
  ]
  const changeOpening = (id: string, key: 'godownId' | 'date' | 'quantity', value: string) =>
    setOpeningRows(current => current.map(row => row.mutationId === id ? { ...row, [key]: value } : row))
  const nextGodown = activeGodowns.find(godown => !openingRows.some(row => row.godownId === godown.id))
  const [batchOpening, setBatchOpening] = useState('')
  const [batchDate, setBatchDate] = useState('')
  const [batchGodown, setBatchGodown] = useState<string>(MAIN_GODOWN)
  const activeCategories = inventory?.categories?.data?.filter(row => !row.archived) ?? []
  const itemSettings = inventory?.itemSettings
  const fieldSettings = useQuery({
    ...workspaceReadPolicy,
    queryKey: itemSettingsQueryKey(itemSettings?.scope),
    queryFn: () => itemSettings!.load(),
    enabled: Boolean(itemSettings),
    retry: false,
  })
  const showMrp = !service && fieldSettings.data?.values.mrpEnabled === true
  const definitions = fieldSettings.data?.values.customFields ?? []
  const fieldDefinitions = [
    ...definitions.filter(field => !field.archived),
    ...(intent.item?.customFields ?? []).filter(field => !definitions.some(definition => definition.id === field.id)),
  ]
  const changeCustomField = (id: string, name: string, value: string) => {
    setCustomFields(current => {
      const existing = current.find(field => field.id === id)
      if (!value.trim()) return current.filter(field => field.id !== id)
      return existing ? current.map(field => field.id === id ? { id, name, value } : field) : [...current, { id, name, value }]
    })
  }

  const [name, setName] = useState(item?.name ?? '')
  const [sale, setSale] = useState(() => item ? formatScaledInteger(item.sale, 2) : inventory ? '0' : '')
  const [purchase, setPurchase] = useState(() => item ? formatScaledInteger(item.purchase, 2) : inventory ? '0' : '')
  const [batch, setBatch] = useState<ItemBatchPreview | null>(item?.batch ?? null)
  const [serialised, setSerialised] = useState(() => !item?.batch && Boolean(item?.serials))
  const [serials, setSerials] = useState(() => item?.serials?.map(row => ({ ...row, id: uuidv7() })) ?? [])
  const serialInputs = useRef(new Map<string, HTMLInputElement>())
  const [error, setError] = useState('')
  const nameSchema = createItemSchema.shape.name
  const canSetOpeningStock = Boolean(inventory && !item && !service && !batch && !serialised)
  const openingStockHint = liveItem && !service
    ? `${savedOpeningStockHint} ${stockAdjustmentBlockReason(liveItem.type, liveItem.tracking.mode, inventory?.canWrite) ?? 'Use Adjust Stock instead.'}`
    : undefined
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
      if (!service && thresholdOpen && !threshold.trim()) {
        setSection('Stock Details')
        setError('Enter a low stock quantity or remove the warning.')
        return
      }
      const alternativeUnit = !service && alternativeOpen
        ? { unit: alternative, primaryQtyMilli: parseScaledDecimal(conversion, 3) } : null
      const discountAmount = parseScaledDecimal(discount, 2)
      const salesDiscount = !discount.trim() ? null : discountKind === 'percent'
        ? { kind: 'percent', basisPoints: discountAmount } : { kind: 'fixed', amountPaise: discountAmount }
      const tracking = intent.item?.tracking ?? (batch ? { mode: 'batch', batches: [] }
        : serialised ? {
          mode: 'serial',
          serials: serials
            .filter(row => row.number.trim())
            .map(row => ({ id: row.id, number: row.number, openingGodownId: MAIN_GODOWN })),
        } : { mode: 'none' })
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
        alternativeUnit, salesDiscount, tracking, customFields, image: hasImagePlaceholder ? { kind: 'placeholder' } : null, id: intent.id, name: itemName.data, hsn: hsn.trim() || undefined, unit: (unitLocked ? intent.item?.unit ?? unit : unit).trim(), salePricePaise: salePaise, purchasePricePaise: purchasePaise, gstRateBp, cessRateBp: intent.item?.cessRateBp ?? 0, salePriceIncludesTax, purchasePriceIncludesTax, ...((showMrp || service) && { mrpPaise: showMrp && mrp.trim() ? parseScaledDecimal(mrp, 2) ?? Number.NaN : null }), lowStockAtMilli: !service && threshold.trim() ? parseScaledDecimal(threshold, 3) ?? Number.NaN : null })
      if (!parsed.success || !unit.trim()) {
        const issue = parsed.success ? undefined : parsed.error.issues[0]
        const field = issue?.path[0]
        setSection(field === 'tracking' && serialised ? 'IMEI/Serial No' : field === 'customFields' ? 'Custom Fields'
          : field === 'salesDiscount' || field === 'mrpPaise' ? 'Pricing Details' : field === 'alternativeUnit' || field === 'sku' || field === 'lowStockAtMilli' ? 'Stock Details' : 'Basic Details')
        setError(issue ? issue.path.join('.') + ': ' + issue.message : 'Enter a measuring unit.')
        return
      }
      const unitError = itemAlternativeUnitError(parsed.data.type, parsed.data.unit, parsed.data.alternativeUnit)
      if (unitError) { setSection('Stock Details'); setError(unitError); return }
      const batchRequest = batchSave?.success && batchSave.data.action === 'save' ? batchSave.data : undefined
      const opening: OpeningStockRequest[] = []
      if (canSetOpeningStock) {
        for (const row of openingRows.filter(entry => entry.quantity.trim())) {
          const qtyMilli = parseScaledDecimal(row.quantity, 3)
          if (qtyMilli === 0) continue
          const result = openingStockSchema.safeParse({
            mutationId: row.mutationId, godownId: row.godownId, date: row.date, itemId: intent.id, qtyMilli,
          })
          if (!result.success || row.date > today || !activeGodowns.some(godown => godown.id === row.godownId) ||
            opening.some(entry => entry.godownId === row.godownId)) {
            setSection('Stock Details')
            setError('Enter a positive opening quantity, an active godown and an As of Date of today or earlier. Use each godown once.')
            return
          }
          opening.push(result.data)
        }
      }
      const snapshot = JSON.stringify([parsed.data, batchRequest, opening])
      if (submitted.current !== null && submitted.current !== snapshot) { setError('Restore the previous values before retrying an uncertain save.'); return }
      if (action.pending) return
      setSaveAnother(another)
      void action.run(async () => {
        setError('')
        try {
          if (intent.item) {
            const { id: _id, priceIsInclusive: _legacyTax, hsn: code, tracking: _tracking, categoryId: nextCategory, ...values } = parsed.data
            await inventory.updateItem(intent.item.id, { ...values, ...(nextCategory === intent.item.categoryId ? {} : { categoryId: nextCategory }), ...(code !== (intent.item.hsn || undefined) ? { hsn: code ?? '' } : {}), baseVersion: intent.item.version })
          } else await inventory.createItem(parsed.data, batchRequest, opening)
          if (another && !intent.item) {
            setIntent({ id: uuidv7(), batchId: uuidv7(), batchMutationId: uuidv7(), item: undefined })
            submitted.current = null
            setName(''); setHsn(''); setGstRateBp(0); setUnit('PCS'); setSale('0'); setPurchase('0')
            setThreshold(''); setThresholdOpen(false); setSection('Basic Details')
            setService(false); onCategoryChange(''); setSku(''); setOnline(false); setDescription(''); setHasImagePlaceholder(false)
            setAlternative(''); setAlternativeOpen(false); setConversion(''); setDiscountKind('percent'); setDiscount(''); setSalePriceIncludesTax(false); setPurchasePriceIncludesTax(false); setMrp(''); setCustomFields([])
            setBatch(null); setSerialised(false); setSerials([]); setBatchOpening(''); setBatchDate(''); setBatchGodown(MAIN_GODOWN)
            setOpeningRows([newOpeningRow(MAIN_GODOWN, today)])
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

  return <><Modal title={item ? 'Edit Item' : 'Create New Item'} className="party-create-dialog party-settings-dialog" onClose={() => { if (!action.pending) onClose() }}>
    <WorkspaceForm inert={action.pending} className="party-create-form inventory-item-form" noValidate onSubmit={() => { if (item || inventory?.canWrite) save() }}>
      <div className="party-dialog-layout">
        <nav className="party-section-nav" aria-label="Item details sections">
          {sections.filter(label => (label !== 'Batch Details' || batch) && (label !== 'IMEI/Serial No' || serialised)).map(label => <div key={label}>
            {label === 'Stock Details' && <h3>Advanced Details</h3>}
            <Button type="button" aria-current={section === label ? 'step' : undefined} onClick={() => setSection(label)}>{(() => { const Icon = sectionIcons[label]; return <Icon size={17} /> })()}{label}{(label === 'Basic Details' || label === 'Batch Details' || label === 'IMEI/Serial No') && <em>*</em>}</Button>
          </div>)}
        </nav>
        <div className="party-section-content">
          <p className="mb-3 text-ink-muted">{inventory ? 'Store visibility and discounts are saved as item preferences. Serial setup does not post stock.' : item ? 'Preview. Changes apply to this Inventory session.' : 'Preview. Item saving is unavailable.'}</p>
          {error && <p className="party-form-error mb-2" role="alert">{error}</p>}
          <div hidden={section !== 'Basic Details'} className="party-form-card">
            <div className="party-form-grid">
              <PartyField label="Item Type" required><div className="party-type-options" role="radiogroup" aria-label="Item Type">
                <label>Product <FormInput type="radio" name="item-type" disabled={typeLocked} checked={!service} onChange={() => setService(false)} /></label>
                <label>Service <FormInput type="radio" name="item-type" disabled={typeLocked} checked={service} onChange={() => { setService(true); setBatch(null); setSerialised(false) }} /></label>
              </div></PartyField>
              <CategorySelect label="Category" itemCategories
                disabled={Boolean(inventory && !inventory.categories?.data)}
                categories={inventory ? activeCategories.map(row => row.name) : categories}
                value={inventory ? inventory.categories?.data?.find(row => row.id === category)?.name ?? (category ? 'Current category' : '') : category}
                onChange={name => onCategoryChange(inventory ? activeCategories.find(row => row.name === name)?.id ?? '' : name)}
                onEditCategory={onEditCategory} />
              <label className="party-form-field"><span className="outlined-field-caption">Item Name <em>*</em></span><FormInput placeholder="Enter item name" maxLength={200} value={name} onChange={event => setName(event.target.value)} required /></label>
              <label className="inventory-item-toggle inventory-item-online-toggle">Show Item in Online Store <FormInput type="checkbox" role="switch" disabled={!inventory} checked={online} onChange={event => setOnline(event.target.checked)} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Sales Price</span>
                <span className="party-input-group"><span>₹</span><FormInput inputMode="decimal" placeholder="0.00" disabled={(!item && !inventory) || !!batch} value={sale} onChange={event => setSale(event.target.value)} />{inventory ? saleTaxMode : <span>With Tax</span>}</span>
              </label>
              {gstPicker()}
              {!batch && <>{measuringUnit}
              <FieldHint label="Opening Stock" aboveField={!item} hint={canSetOpeningStock ? newOpeningStockHint : openingStockHint}>
                <label className="party-form-field inventory-basic-opening-stock">
                  <span className="outlined-field-caption" data-persistent>Opening Stock</span>
                  <span className="party-input-group">
                    <FormInput disabled value={liveItem ? '—' : item ? formatQty(item.quantity) : ''} placeholder={service ? 'Unavailable for services' : `ex: 150 ${unit}`} />
                    {!service && <span className={inventory && item ? 'inventory-opening-stock-unit' : undefined}>{unit}</span>}
                  </span>
                </label>
              </FieldHint></>}
            </div>
          </div>
          <div hidden={section !== 'Basic Details'} className="inventory-item-tracking-options">
            <div className="party-form-grid">
              <label className="inventory-item-toggle">
                <span>Enable Batching <Info size={14} aria-label="Track stock by batch" /></span>
                <FormInput type="checkbox" role="switch" title={serialised ? trackingConflict : undefined} disabled={service || serialised || !!item?.batch || !!liveItem} checked={!!batch || liveItem?.tracking.mode === "batch"} onChange={event => {
                  if (event.target.checked) {
                    setBatch({ number: 'Batch #1', expiryDate: '', manufacturingDate: '' })
                    setSection('Batch Details')
                  } else {
                    setBatch(null)
                  }
                  setError('')
                }} />
              </label>
              <label className="inventory-item-toggle"><span>Enable Serialisation <Info size={14} aria-label="Track individual units by serial number" /></span><FormInput type="checkbox" role="switch" title={batch ? trackingConflict : undefined} disabled={service || !!batch || !!item?.serials || !!liveItem} checked={serialised || liveItem?.tracking.mode === "serial"} onChange={event => {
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
              <label className="party-form-field"><span className="outlined-field-caption">Batch No. *</span><FormInput required disabled={!batch} maxLength={100} value={batch?.number ?? ''} onChange={event => { if (batch) setBatch({ ...batch, number: event.target.value }) }} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Measuring Unit</span><FormInput disabled value={item?.unit ?? unit} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><FormInput inputMode="decimal" disabled={!inventory} value={batchOpening} onChange={event => setBatchOpening(event.target.value)} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">As of Date</span><FormInput type="date" disabled={!inventory} value={batchDate} onChange={event => setBatchDate(event.target.value)} /></label>
              {inventory && <label className="party-form-field"><span className="outlined-field-caption">Opening Godown</span><FormSelect value={batchGodown} onChange={event => setBatchGodown(event.target.value)}>
                <option value={MAIN_GODOWN}>Main Godown</option>
                {inventory.godowns.data?.filter(row => row.id !== MAIN_GODOWN && !row.archived).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
              </FormSelect></label>}
              <label className="party-form-field"><span className="outlined-field-caption">Exp Date</span><FormInput type="date" disabled={!batch} min={batch?.manufacturingDate || undefined} value={batch?.expiryDate ?? ''} onChange={event => { if (batch) setBatch({ ...batch, expiryDate: event.target.value }) }} /></label>
              <label className="party-form-field"><span className="outlined-field-caption">MFG Date</span><FormInput type="date" disabled={!batch} max={batch?.expiryDate || undefined} value={batch?.manufacturingDate ?? ''} onChange={event => { if (batch) setBatch({ ...batch, manufacturingDate: event.target.value }) }} /></label>
            </div>
          </div>}
          {serialised && <div hidden={section !== 'IMEI/Serial No'} className="party-form-card">
            <div className="party-form-grid">
              <label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><FormInput readOnly value={new Set(serials.filter(row => itemSerialNumberSchema.safeParse(row.number).success).map(row => row.number.trim().toLowerCase())).size} /></label>
              {measuringUnit}
              <p className="party-form-note party-form-wide"><Info size={16} /> You can copy Serial Numbers from Excel or Google Sheets and paste here.</p>
              <div className="inventory-table-wrap party-form-wide inventory-serial-entry">
                <WorkspaceTable
                  embedded
                  header={<tr><th scope="col">IMEI/Serial No</th><th scope="col">Date Created</th><th scope="col"><span className="sr-only">Actions</span></th></tr>}
                >
                  {serials.map((row, index) => {
                    const value = row.number.trim()
                    const invalid = !!row.number && !itemSerialNumberSchema.safeParse(row.number).success
                    const duplicate = !!value && serials.some(other => other.id !== row.id && other.number.trim().toLowerCase() === value.toLowerCase())
                    return <tr key={row.id}><td><FormInput aria-label={`Serial number ${index + 1}`} aria-invalid={invalid || duplicate} value={row.number} readOnly={!!item?.serials}
                      ref={element => { if (element) serialInputs.current.set(row.id, element); else serialInputs.current.delete(row.id) }}
                      onChange={event => { const number = event.target.value; setSerials(current => current.map(entry => entry.id === row.id ? { ...entry, number } : entry)) }}
                      onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); if (!item?.serials) addSerial(true) } }}
                      onPaste={event => {
                        const values = event.clipboardData.getData('text').split(/[\r\n\t]+/).map(entry => entry.trim()).filter(Boolean)
                        if (values.length < 2 || item?.serials) return
                        event.preventDefault()
                        setSerials(current => current.flatMap(entry => entry.id === row.id ? [{ ...entry, number: values[0]! }, ...values.slice(1).map(newSerial)] : [entry]))
                      }} />{(invalid || duplicate) && <small className="party-form-error" role="alert">{invalid ? `Serial number length must be between 1 and ${ITEM_SERIAL_MAX_LENGTH}.` : 'This serial number already exists.'}</small>}</td>
                      <td>{row.created}</td><td><IconButton type="button" disabled={!!item?.serials} aria-label={`Remove serial number ${index + 1}`} onClick={() => setSerials(current => current.filter(entry => entry.id !== row.id))}><Trash2 size={16} /></IconButton></td></tr>
                  })}
                </WorkspaceTable>
                <div className="inventory-actions"><Button type="button" disabled={!!item?.serials} onClick={() => addSerial()}>+ Add New Serial Number</Button><Button type="button" disabled={!!item?.serials} onClick={() => addSerial(true)}><ScanBarcode size={16} /> Scan Serial No</Button></div>
              </div>
            </div>
          </div>}
          <div hidden={section !== 'Stock Details'} className="party-form-card">
            <div className="party-form-grid">
              <div className="party-form-field">
                <label className="outlined-field-caption" htmlFor={fieldId + '-sku'}>Item Code / SKU</label>
                <div className="party-input-group inventory-sku-group">
                  <FormInput id={fieldId + '-sku'} disabled={!inventory} maxLength={100} value={inventory ? sku : item?.code ?? ''} onChange={event => setSku(event.target.value)} placeholder="Enter code" />
                  {!item && inventory && !canViewBarcode && <Button type="button" onClick={() => setSku(generateItemBarcodeCode())}>Generate Barcode</Button>}
                  {(item || (inventory && canViewBarcode)) && <Button type="button" disabled={!canViewBarcode} title={canViewBarcode ? 'Preview the item barcode' : 'Save a printable item code to view its barcode'}
                    onClick={() => setBarcodeOpen(true)}>View Barcode</Button>}
                </div>
              </div>
              <div className="party-form-field">
                <label className="outlined-field-caption" htmlFor={fieldId + '-hsn'}>HSN Code</label>
                <FormInput id={fieldId + '-hsn'} disabled={!inventory} maxLength={8} value={hsn} onChange={event => setHsn(event.target.value)} placeholder="Enter HSN code" />
                {inventory && <Button className="inventory-stock-link" type="button" onClick={() => setHsnFinderOpen(true)}>Find HSN Code</Button>}
              </div>
              {measuringUnit}
              <div className="party-form-wide">
                {!alternativeOpen || service ? <Button type="button" className="inventory-stock-link" disabled={!inventory || service} onClick={() => setAlternativeOpen(true)}>+ Alternative Unit</Button>
                  : <div className="party-form-grid inventory-stock-options">
                    <div className="party-form-field"><SearchSelect label="Secondary Unit" placeholder="Select Secondary Unit" options={alternativeOptions} value={alternative} onChange={setAlternative} clearOnSearch={false} /></div>
                    <label className="party-form-field"><span className="outlined-field-caption" data-persistent>Conversion Rate <em>*</em></span>
                      <span className="party-input-group"><span>1 {alternative || 'unit'} =</span><FormInput inputMode="decimal" value={conversion} onChange={event => setConversion(event.target.value)} /><span>{unit}</span></span>
                    </label>
                    <Button type="button" className="inventory-stock-link party-form-wide" onClick={() => { setAlternativeOpen(false); setAlternative(''); setConversion('') }}>× Remove Alternative Unit</Button>
                  </div>}
              </div>
              {canSetOpeningStock ? <div className="party-form-wide inventory-stock-options inventory-opening-rows">
                {openingRows.map((row, index) => <div className="inventory-opening-row" key={row.mutationId}>
                  <label className="party-form-field"><span>Godown</span>
                    <FormSelect aria-label={`Opening stock godown ${index + 1}`} value={row.godownId} onChange={event => changeOpening(row.mutationId, 'godownId', event.target.value)}>
                      {activeGodowns.filter(godown => godown.id === row.godownId ||
                        !openingRows.some(entry => entry.godownId === godown.id)).map(godown => <option key={godown.id} value={godown.id}>{godown.name}</option>)}
                    </FormSelect>
                  </label>
                  <label className="party-form-field"><span>Opening Stock</span>
                    <span className="party-input-group"><FormInput inputMode="decimal" aria-label={`Opening stock quantity ${index + 1}`}
                      placeholder={`ex: 150 ${unit}`} value={row.quantity} onChange={event => changeOpening(row.mutationId, 'quantity', event.target.value)} /><span>{unit}</span></span>
                  </label>
                  <label className="party-form-field"><span>As of Date</span>
                    <FormInput type="date" max={today} aria-label={`Opening stock date ${index + 1}`} value={row.date} onChange={event => changeOpening(row.mutationId, 'date', event.target.value)} />
                  </label>
                  {openingRows.length > 1 && <Button type="button" className="inventory-stock-link" onClick={() => setOpeningRows(current => current.filter(entry => entry.mutationId !== row.mutationId))}>Remove godown</Button>}
                </div>)}
                <Button type="button" className="inventory-stock-link" disabled={!nextGodown} onClick={() => {
                  if (nextGodown) setOpeningRows(current => [...current, newOpeningRow(nextGodown.id, today)])
                }}>+ Add Stock to Another Godown</Button>
              </div> : <>
                <label className="party-form-field"><span className="outlined-field-caption">Godown</span><FormSelect disabled><option>Main Godown</option></FormSelect></label>
                <FieldHint label="Opening Stock" hint={openingStockHint}><label className="party-form-field"><span className="outlined-field-caption">Opening Stock</span><FormInput disabled value={liveItem ? '—' : item ? formatQty(item.quantity) : ''} placeholder="Enter quantity" /></label></FieldHint>
                <label className="party-form-field"><span className="outlined-field-caption">As of Date</span><FormInput disabled value="—" /></label>
              </>}
              <div className={`party-form-wide${thresholdOpen && !service ? ' inventory-stock-options' : ''}`}>
                {thresholdOpen && !service && <label className="party-form-field inventory-low-stock-input"><span>Low Stock Quantity</span>
                  <span className="party-input-group"><FormInput inputMode="decimal" placeholder="Enter Low Stock Quantity" value={threshold} onChange={event => setThreshold(event.target.value)} /><span>{unit}</span></span>
                </label>}
                <FieldHint label="Low stock quantity warning" hint={lowStockHint} inline>
                  <Button type="button" className="inventory-stock-link" disabled={!inventory || service} aria-expanded={thresholdOpen && !service}
                    onClick={() => { if (thresholdOpen) setThreshold(''); setThresholdOpen(!thresholdOpen) }}>
                    {thresholdOpen && !service ? '× Remove Low Stock Quantity Warning' : '+ Enable Low Stock Quantity Warning'}
                  </Button>
                </FieldHint>
              </div>
              <label className="party-form-field party-form-wide"><span className="outlined-field-caption">Description</span><FormTextarea disabled={!inventory} maxLength={2000} placeholder="Enter description" value={description} onChange={event => setDescription(event.target.value)} /></label>
              <div className="party-form-wide inventory-image-upload">
                <CloudUpload size={24} aria-hidden="true" />
                <div><p>{hasImagePlaceholder ? 'Image placeholder added' : 'Item image'}</p><small>Save a placeholder for now. File upload is unavailable.</small></div>
                <Button type="button" disabled={!inventory?.canWrite} onClick={() => setHasImagePlaceholder(value => !value)}>
                  {hasImagePlaceholder ? 'Remove image placeholder' : 'Add image placeholder'}
                </Button>
              </div>
            </div>
          </div>
          <div hidden={section !== 'Pricing Details'} className="party-form-card">
            <div className="party-form-grid inventory-pricing-grid">
              <div className="party-form-field inventory-pricing-field">
                <label htmlFor={fieldId + '-sale'}>Sales Price</label>
                <div className="party-input-group"><span aria-hidden="true">₹</span>
                  <FormInput id={fieldId + '-sale'} inputMode="decimal" disabled={!item && !inventory} value={sale} onChange={event => setSale(event.target.value)} placeholder="ex: 200" />
                  {inventory && saleTaxMode}
                </div>
              </div>
              <div className="party-form-field inventory-pricing-field">
                <label htmlFor={fieldId + '-purchase'}>Purchase Price</label>
                <div className="party-input-group"><span aria-hidden="true">₹</span>
                  <FormInput id={fieldId + '-purchase'} inputMode="decimal" disabled={!item && !inventory} value={purchase} onChange={event => setPurchase(event.target.value)} placeholder="ex: 200" />
                  {inventory && taxModeSelect('Purchase price tax mode', purchasePriceIncludesTax, setPurchasePriceIncludesTax)}
                </div>
              </div>
              {showMrp && <div className="party-form-field inventory-pricing-field">
                <label htmlFor={fieldId + '-mrp'}>MRP</label>
                <div className="party-input-group"><span aria-hidden="true">₹</span>
                  <FormInput id={fieldId + '-mrp'} inputMode="decimal" value={mrp} onChange={event => setMrp(event.target.value)} placeholder="Optional" />
                </div>
              </div>}
              {gstPicker(true)}
              <div className="party-form-field inventory-pricing-field">
                <FieldHint label="Discount on Sales Price" hint="Stores a percentage or fixed-amount discount. Leave blank for no discount." inline>
                  <label htmlFor={fieldId + '-discount'}>Discount on Sales Price</label>
                </FieldHint>
                <div className="party-input-group">
                  <FormInput id={fieldId + '-discount'} inputMode="decimal" disabled={!inventory} value={discount} onChange={event => setDiscount(event.target.value)} placeholder="ex: 12" />
                  <FormSelect aria-label="Sales discount type" disabled={!inventory} value={discountKind}
                    onChange={event => setDiscountKind(event.target.value === 'fixed' ? 'fixed' : 'percent')}>
                    <option value="percent">%</option><option value="fixed">₹</option>
                  </FormSelect>
                </div>
              </div>
              {inventory && <small className="party-form-wide text-ink-muted">The item catalogue stores one tax mode. Purchase price has no separate tax setting.</small>}
            </div>
          </div>
          {section === 'Custom Fields' && <div className="party-form-card">
            <p className="party-custom-note"><Info size={15} aria-hidden="true" /> To add or manage item custom fields, go to
              <Button type="button" className="inline-flex items-center gap-1" disabled={!onSettings} onClick={onSettings}>Item Settings <ExternalLink size={12} aria-hidden="true" /></Button>
            </p>
            {itemSettings && fieldSettings.isFetching && !fieldSettings.data && <ContentSkeleton label="Loading custom fields" cards={1} />}
            {itemSettings && (fieldSettings.isError || fieldSettings.isPaused) && !fieldSettings.data &&
              <AsyncError title="Could not load custom fields." onRetry={() => { void fieldSettings.refetch() }} />}
            {fieldDefinitions.length ? <div className="party-form-grid mt-4">
              {fieldDefinitions.map(field => <label className="party-form-field" key={field.id}>
                <span className="outlined-field-caption">{field.name}</span>
                <FormInput maxLength={1000} placeholder="Enter Value" value={customFields.find(row => row.id === field.id)?.value ?? ''}
                  onChange={event => changeCustomField(field.id, field.name, event.target.value)} />
              </label>)}
            </div> : (!itemSettings || fieldSettings.data) && <p className="mt-4 text-ink-muted">No custom fields configured.</p>}
          </div>}
        </div>
      </div>
      <footer className="party-dialog-footer">
        <Button type="button" onClick={onClose}>Cancel</Button>
        {trackingNeedsApi && <small>Saving item tracking requires API support.</small>}
        <div>{!item && <PendingButton type="button" pending={action.pending && saveAnother} disabled={!inventory?.canWrite || action.pending || trackingNeedsApi} onClick={() => save(true)}>Save &amp; New</PendingButton>}<PendingButton type="submit" pending={action.pending && !saveAnother} disabled={(inventory ? !inventory.canWrite : !item) || action.pending || trackingNeedsApi} className="party-dialog-save">Save Item</PendingButton></div>
      </footer>
    </WorkspaceForm>
  </Modal>
    {barcodeOpen && <ViewBarcodePreview businessName={businessName} printHref={printHref}
      item={{ name: item?.name ?? (name.trim() || 'New Item'), code: barcodeCode, sale: item?.sale ?? parseScaledDecimal(sale, 2) ?? 0 }} onClose={() => setBarcodeOpen(false)} />}
    {hsnFinderOpen && <HsnFinder items={inventory?.catalog.data?.items ?? []} pagedCatalog={inventory?.pagedCatalog} onClose={() => setHsnFinderOpen(false)}
      onSelect={code => { setHsn(code); setHsnFinderOpen(false) }} />}
  </>
}
