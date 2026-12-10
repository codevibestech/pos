import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import './invoice-editor.css'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { uuidv7 } from 'uuidv7'
import { useQuery } from '@tanstack/react-query'
import { CircleX, Settings, Smartphone } from 'lucide-react'
import { formatShopperDeliveryAddress, type BankAccount, type PartyProfile, type PostedTransaction, type OnlineOrder } from '@pos/contracts'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import { SALES_INVOICES_PATH } from './routes.ts'
import CreatePartyDialog from '../parties/CreatePartyDialog.tsx'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { InvoiceFooterFields } from './InvoiceFooterFields.tsx'
import { InvoiceQuickSettings, type InvoiceQuickSettingsSection } from './InvoiceQuickSettings.tsx'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { InvoiceItemPicker, type InvoiceBatchDetails, type InvoiceItemSelection } from './InvoiceItemPicker.tsx'
import { formatINR, formatQty, formatScaledInteger, parseExactScaledDecimal, mulDiv, sumPaise, QTY_SCALE, calculateStorefrontQuote } from '@pos/domain'
import { workspaceReadPolicy } from '../readPolicy.ts'
import { useLiveInvoice, type LiveInvoiceActions } from './useLiveInvoice.tsx'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { OnlineInvoiceReview } from '../online-orders/OnlineInvoiceReview.tsx'
import { estimatePurchaseLine, invoiceUnitIssue } from './invoiceDraft.ts'
import type { QuotationInvoicePrefill } from '../quotations/quotationRecord.ts'
import { FormInput, FormSelect, FormTextarea } from '../../components/FormControls.tsx'
import { VoucherEditorDetails, VoucherEditorHeader, VoucherEditorLayout, VoucherEditorPanel, VoucherEditorSection, VoucherItemActions } from './VoucherEditorLayout.tsx'
import { PurchasePhoneUpload } from '../purchases/PurchaseBillCapture.tsx'
import { VoucherBillTo, type VoucherBillingParty } from './VoucherBillTo.tsx'

const button = workspaceButton
const add = 'rounded border border-dashed border-current text-sm text-primary-deep'
const field = workspaceField + ' w-full'
const columns = ['No', 'Items', 'HSN', 'Batch No.', 'Exp. Date', 'Mfg Date', 'Qty', 'Price/Item (₹)', 'Discount', 'Tax', 'Amount (₹)']

function SettingsButton({ label, onClick }: { label: string; onClick?: () => void }) {
  return <IconButton className={button + ' px-2 enabled:cursor-pointer'} type="button" aria-label={label} disabled={!onClick} onClick={onClick}><Settings size={16} /></IconButton>
}

export type CreditNoteEditor = {
  automatic?: boolean; serial: string; prefix: string | undefined; date: string; note: string; error: string
  busy: boolean; uncertain: boolean; canWrite: boolean
  setSerial: (value: string) => void; setDate: (value: string) => void; setNote: (value: string) => void
  save: () => void; register: () => void
  quantities: Record<string, string>; setQuantity: (id: string, value: string) => void
  lineDetails: (id: string) => ReactNode
}

export function CreateSalesInvoiceView({ kind = 'sale', businessName, partyScope, loadParties, loadParty, loadBankAccounts, loadItems, loadGodowns, pagedItems, showPurchasePrice, renderCreateItem, invoiceId, posted, duplicate = false, creditNote = false, initialOrder, initialParty, backHref = SALES_INVOICES_PATH, liveActions, creditEditor, onlineSource, quotationSource }: {
  kind?: 'sale' | 'purchase'
  /** Converting a saved quotation: its items, rates, tax and line discounts start the invoice. */
  quotationSource?: QuotationInvoicePrefill | undefined
  onlineSource?: { quotationNumber: string; lines: InvoiceItemSelection[] } | undefined
  creditEditor?: CreditNoteEditor | undefined
  liveActions?: LiveInvoiceActions | undefined
  initialParty?: PartyProfile | undefined
  initialOrder?: OnlineOrder
  backHref?: string
  creditNote?: boolean
  duplicate?: boolean
  businessName: string
  invoiceId?: string | undefined
  posted?: PostedTransaction | undefined
  partyScope: string
  loadParties: (search: string) => Promise<VoucherBillingParty[]>
  loadParty: (id: string) => Promise<PartyProfile>
  loadBankAccounts: () => Promise<BankAccount[]>
  loadItems: Parameters<typeof InvoiceItemPicker>[0]["loadItems"]
  pagedItems?: boolean
  loadGodowns: Parameters<typeof InvoiceItemPicker>[0]["loadGodowns"]
  showPurchasePrice: boolean
  renderCreateItem?: ((onClose: () => void) => ReactNode) | undefined
}) {
  const isEdit = !!invoiceId && !duplicate && !creditNote
  const invoiceNumber = isEdit ? posted?.number ?? '' : ''
  const purchase = kind === 'purchase'
  const documentLabel = creditNote ? purchase ? 'Debit Note' : 'Credit Note' : purchase ? 'Purchase Invoice' : 'Sales Invoice'
  const title = (isEdit ? 'Update ' : 'Create ') + documentLabel
  const [phoneUpload, setPhoneUpload] = useState(false)
  const itemPrice = (item: InvoiceItemSelection['item']) => purchase ? item.purchasePricePaise : item.salePricePaise
  const [removed, setRemoved] = useState<string[]>([])
  const [preview, setPreview] = useState(false)
  const [quickSettingsSection, setQuickSettingsSection] = useState<InvoiceQuickSettingsSection | null>(null)
  const savedLines = (posted?.lines.map(line => ({
    id: line.id, name: line.nameSnapshot, hsn: line.hsnSnapshot, unit: line.unitSnapshot, quantity: line.qtyMilli,
    price: line.ratePaise, discount: line.discountPaise, rate: line.gstRateBp, total: line.totalPaise,
    tax: line.cgstPaise + line.sgstPaise + line.igstPaise + line.cessPaise,
    batches: line.batchSnapshots,
  })) ?? initialOrder?.quote.lines.map(line => ({ id: line.itemId, name: line.name, hsn: null, unit: line.unit, quantity: line.qtyMilli, price: line.ratePaise, discount: 0, rate: line.gstRateBp, tax: line.taxPaise, total: line.totalPaise, batches: undefined })) ?? [])
    .filter(line => !removed.includes(line.id))
  const { createParty, partyIntegration } = useWorkspaceUI()
  const [creatingParty, setCreatingParty] = useState(false)
  const [itemPickerOpen, setItemPickerOpen] = useState(false)
  const [scanMode, setScanMode] = useState(false)
  const [lines, setLines] = useState<InvoiceItemSelection[]>(()=>onlineSource?.lines ?? quotationSource?.lines ?? [])
  const [overrides, setOverrides] = useState<Record<string, { rate?: string; discount?: string; gst?: string; cess?: number; inclusive?: boolean; unit?: string; quantity?: string }>>(()=>quotationSource ? { ...quotationSource.overrides } : Object.fromEntries((liveActions?.onlineQuote?.lines??[]).map(line=>[line.itemId,{rate:formatScaledInteger(line.ratePaise,2),gst:formatScaledInteger(line.gstRateBp,2),cess:line.cessRateBp,inclusive:line.rateIsInclusive,discount:'0'}])))
  const [lineDetails, setLineDetails] = useState<Record<string, { description?: string; hsn?: string }>>({})
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [localDate, setLocalDate] = useState(() => (isEdit ? posted?.date : undefined) ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  const invoiceDate = creditEditor?.date ?? localDate
  const setInvoiceDate = creditEditor?.setDate ?? setLocalDate
  const [paymentTerms, setPaymentTerms] = useState<string | null>(() => (isEdit || (purchase && duplicate)) && posted?.dueDate
    ? String((Date.parse(posted.dueDate) - Date.parse(posted.date)) / 86_400_000) : null)
  const dueDate = Number.isFinite(Date.parse(invoiceDate)) && paymentTerms ? (() => {
    const date = new Date(invoiceDate)
    date.setUTCDate(date.getUTCDate() + Number(paymentTerms))
    return date.toISOString().slice(0, 10)
  })() : ''
  const [pickerOpen, setPickerOpen] = useState(false)
  const [party, setParty] = useState<VoucherBillingParty | null>(() => posted
    ? { id: posted.partyId, name: posted.partyNameSnapshot, phone: null }
    : initialParty ? { id: initialParty.id, name: initialParty.name, phone: initialParty.phone }
    : initialOrder ? { id: initialOrder.id, name: initialOrder.recipient.name, phone: initialOrder.phone } : null)
  const [shippingChoice, setShippingChoice] = useState<string>()
  const [changingShipping, setChangingShipping] = useState(false)
  const partyProfile = useQuery({
    ...workspaceReadPolicy,
    ...(initialParty && party?.id === initialParty.id ? { initialData: initialParty } : {}),
    queryKey: ['invoice-party-profile', partyScope, party?.id],
    enabled: !!party && party.id !== invoiceId && party.id !== initialOrder?.id && !isEdit && !creditEditor,
    queryFn: () => loadParty(party!.id),
  })
  const shipping = partyProfile.data?.shipping
  const address = liveActions?.onlineQuote ? liveActions.onlineQuote.shipping : creditEditor ? posted?.shippingAddressSnapshot ?? undefined : shipping?.addresses.find(row => row.id === (shippingChoice ?? shipping.defaultAddressId))
  const openPartyPicker = () => { setSearch(''); setPickerOpen(true) }
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])
  const parties = useQuery({
    ...workspaceReadPolicy,
    queryKey: ['invoice-party-picker', partyScope, query],
    enabled: pickerOpen,
    queryFn: () => loadParties(query),
  })
  const [draftId] = useState(() => uuidv7())
  const lineIds = useRef(new Map<string, string>())
  const lineId = (key: string) => {
    if (!lineIds.current.has(key)) lineIds.current.set(key, uuidv7())
    return lineIds.current.get(key)!
  }
  const itemDraftLines = lines.map(line => ({ id: lineId(line.item.id), itemId: line.item.id, qtyMilli: overrides[line.item.id]?.unit ? invoiceInputValue(overrides[line.item.id]?.quantity ?? '', 3) : line.quantity,
    ...(overrides[line.item.id]?.unit ? { sellingUnit: overrides[line.item.id]!.unit! } : {}),
    ...(overrides[line.item.id]?.rate !== undefined ? { ratePaise: invoiceInputValue(overrides[line.item.id]!.rate!, 2) } : {}),
    ...(overrides[line.item.id]?.discount !== undefined ? { discountPaise: invoiceInputValue(overrides[line.item.id]!.discount!, 2) } : {}),
    ...(overrides[line.item.id]?.gst !== undefined ? { gstRateBp: invoiceInputValue(overrides[line.item.id]!.gst!, 2) } : {}),
    ...(overrides[line.item.id]?.cess !== undefined ? {cessRateBp:overrides[line.item.id]!.cess!}:{}),
    ...(overrides[line.item.id]?.inclusive !== undefined ? { rateIsInclusive: overrides[line.item.id]!.inclusive! } : {}),
    ...(line.serialSelections ? { serialSelections: line.serialSelections } : line.item.type === 'product' ? { stockAllocations: line.stockAllocations ?? Object.entries(line.quantities).filter(([, quantity]) => quantity > 0).map(([godownId, qtyMilli]) => ({ godownId, qtyMilli, batchId: null })) } : {}),
  }))
  const draftIssue = purchase && duplicate && posted?.lines.some(line => !removed.includes(line.id) && line.serialSelections?.length)
    ? 'Remove copied serial-tracked lines and add the serials from the new receipt.'
    : lines.map(line => overrides[line.item.id]?.unit && line.item.alternativeUnit
      ? invoiceUnitIssue(overrides[line.item.id]?.quantity ?? '', line.item.alternativeUnit.primaryQtyMilli, line.quantity, line.item.name)
      : undefined).find(Boolean)
  const live = useLiveInvoice(liveActions, {
    kind, id: draftId, partyId: party?.id ?? '', date: invoiceDate, dueDate: dueDate || null,
    ...(purchase ? { shippingAddressId: null } : shippingChoice !== undefined ? { shippingAddressId: shippingChoice || null } : {}),
    lines: [
      ...(duplicate ? (posted?.lines ?? []).filter(line => !removed.includes(line.id)).map(line => ({
        id: lineId(line.id), itemId: line.itemId, qtyMilli: line.qtyMilli, ratePaise: line.ratePaise,
        gstRateBp: line.gstRateBp, cessRateBp: line.cessRateBp, discountPaise: line.discountPaise,
        rateIsInclusive: line.rateIsInclusive, sellingUnit: line.unitSnapshot,
        ...(line.stockAllocations?.length ? { stockAllocations: line.stockAllocations.map(allocation => ({ godownId: allocation.godownId, batchId: allocation.batchId, qtyMilli: allocation.qtyMilli })) } : {}),
        ...(!purchase && line.serialSelections?.length ? { serialSelections: line.serialSelections } : {}),
      })) : []),
      ...itemDraftLines,
    ],
  }, partyScope, loadBankAccounts, draftIssue, quotationSource?.supplyType)
  const liveEnabled = !!liveActions && !isEdit && !creditNote
  const resolvedLines = new Map(live.current?.invoice.lines.map(line => [line.id, line]))
  const purchaseLineAmounts = purchase && liveEnabled ? itemDraftLines.map((draft, index) =>
    resolvedLines.get(draft.id) ?? estimatePurchaseLine(lines[index]!.item, draft)) : undefined
  const lineTotals = lines.map(({ item, quantity }, index) => purchaseLineAmounts
    ? purchaseLineAmounts[index]?.totalPaise ?? null
    : safeLineEstimate(itemPrice(item), quantity))
  const subtotal = sumInvoiceEstimate([...savedLines.map(line => line.total), ...lineTotals])
  const displayedDiscount = sumInvoiceEstimate([
    ...savedLines.map(line => line.discount),
    ...(purchaseLineAmounts?.map(line => line?.discountPaise ?? 0) ?? []),
  ])
  const displayedTax = sumInvoiceEstimate([
    ...savedLines.map(line => line.tax),
    ...(purchaseLineAmounts?.flatMap(line => line ? [line.cgstPaise, line.sgstPaise, line.igstPaise, line.cessPaise] : []) ?? []),
  ])
  const [discarded, setDiscarded] = useState(false)
  const formRef = useRef<HTMLElement>(null)
  const titleId = useId()
  const modeId = useId()
  useEffect(() => {
    if (live.error) { setPreview(false); requestAnimationFrame(() => (formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') ?? formRef.current?.querySelector<HTMLElement>('[role="alert"]'))?.focus()) }
  }, [live.error])
  const prefix = liveActions?.numberPrefix(invoiceDate)
  const taxInvoice = liveEnabled ? live.current?.invoice : posted
  const previewSavedLines = creditEditor ? savedLines.map(line => ({ ...line, quantity: parseExactScaledDecimal(creditEditor.quantities[line.id] ?? '', 3) ?? 0 })).filter(line => line.quantity > 0) : savedLines
  useEffect(() => {
    if ((!liveEnabled && !creditEditor) || creatingParty || itemPickerOpen || quickSettingsSection || phoneUpload) return
    const keydown = (event: KeyboardEvent) => { if (event.key === 'F7') { event.preventDefault(); if (creditEditor) { if (!creditEditor.busy) creditEditor.save() } else if (!live.busy) void live.save() } }
    document.addEventListener('keydown', keydown)
    return () => document.removeEventListener('keydown', keydown)
  }, [liveEnabled, creatingParty, itemPickerOpen, quickSettingsSection, phoneUpload, live, creditEditor])
  return <UnsavedDraftScope dirty={liveEnabled && live.dirty && !discarded} savingDisabled={live.busy || live.uncertain}
    onSave={() => live.save(false, false)} onDiscard={() => setDiscarded(true)}><VoucherEditorLayout ref={formRef} titleId={titleId}>
    <VoucherEditorHeader titleId={titleId} title={title} backTo={backHref} modeId={modeId} mode={preview ? 'preview' : 'edit'}
      onModeChange={mode => {
        if (mode === 'edit') setPreview(false)
        else if (liveEnabled) void live.showPreview().then(ok => { if (ok) setPreview(true) })
        else setPreview(true)
      }}
      previewDisabled={live.busy || live.uncertain} onSettings={() => setQuickSettingsSection('invoice')}
      shortcutsOpen={shortcutsOpen} onShortcuts={() => setShortcutsOpen(true)}>
      {purchase && !creditNote && !isEdit && <Button type="button" variant="neutral" onClick={() => setPhoneUpload(true)}><Smartphone size={15} />Upload using Phone</Button>}
      {!isEdit && <Button type="button" disabled={!!onlineSource || !!quotationSource || !liveEnabled || !liveActions?.canWrite || live.busy || live.uncertain} title={onlineSource?'One invoice can be linked to this order':undefined} onClick={() => { void live.save(true) }} className={button + ' bg-bg'}>Save &amp; New</Button>}
      <Button type="button" disabled={creditEditor ? !creditEditor.canWrite || creditEditor.busy : !liveEnabled || !liveActions?.canWrite || live.busy} onClick={() => { if (creditEditor) creditEditor.save(); else void live.save() }} className={button + ' border-primary bg-primary text-white'} title={isEdit ? 'Updating posted invoices is unavailable' : undefined}>{(creditEditor?.busy ?? live.busy) ? 'Saving…' : (creditEditor?.uncertain ?? live.uncertain) ? 'Retry same save' : isEdit ? title : 'Save'}</Button>
    </VoucherEditorHeader>
    {creditEditor?.error && <p role="alert" tabIndex={-1} className="whitespace-pre-line rounded border border-danger p-3 text-sm text-danger">{creditEditor.error}</p>}
    {creditEditor && <p className="px-2 text-xs text-ink-muted">Original invoice amounts are shown. Earlier returns may reduce availability. Final {purchase ? 'debit' : 'credit'} amount is confirmed on save.{creditEditor.uncertain && ' Save is unconfirmed; retry the same request before editing.'}</p>}
    {creditEditor && !creditEditor.automatic && !creditEditor.prefix && <Button type="button" className={button} disabled={creditEditor.busy} onClick={creditEditor.register}>Register browser</Button>}
    {liveEnabled && live.error && <div role="alert" tabIndex={-1} className="whitespace-pre-line rounded border border-danger p-3 text-sm text-danger">{live.error}{live.uncertain && <p>Save result is unconfirmed. Editing is locked. Retry the same save to recover the original result safely.</p>}</div>}
    {liveEnabled && liveActions?.numbering!=='automatic' && !prefix && <div className="text-sm">This browser needs a registered device for invoice numbering. <Button type="button" className={button} disabled={live.busy} onClick={() => { void live.register() }}>Register browser</Button></div>}
    {quotationSource && <div className="rounded border border-border bg-white p-3 text-sm" role="note"><p>Converting quotation #{quotationSource.number}. Its items, prices, tax and line discounts are filled in. Allocate stock for each product using Add Item, and add any bill-level charges or discount yourself.</p><p>Quoted total: {formatINR(quotationSource.totalPaise)} · Invoice total: {live.current?formatINR(live.current.invoice.totals.totalPaise):'Preview required'}</p></div>}
    {onlineSource && <div className="rounded border border-border bg-white p-3 text-sm"><p>Converting quotation #{onlineSource.quotationNumber}. Choose a real billing party and allocate stock using Add Item. Original checkout shipping is retained.</p><p>Original total: {formatINR(liveActions!.onlineQuote!.totalPaise)} · Proposed total: {live.current?formatINR(live.current.invoice.totals.totalPaise):'Preview required'}</p>

    </div>}
    {isEdit && <p className="text-sm">{purchase ? 'Posted purchase invoices are read-only. Use Duplicate to start a new purchase invoice, or cancel the original to reverse it.' : 'Posted invoices cannot be edited through the current API. Use cancellation and a new invoice for corrections.'}</p>}
    {liveEnabled && duplicate && <p className="text-sm">Duplicate copies the saved item quantities and rates. Invoice-level discounts, charges and payments start empty; review pricing and stock before saving.</p>}
    <VoucherEditorPanel modeId={modeId} mode="edit" inert={(liveEnabled && (live.busy || live.uncertain)) || !!(creditEditor && (creditEditor.busy || creditEditor.uncertain))} hidden={preview}>
      <VoucherEditorDetails billing={
        <VoucherBillTo party={party} heading={purchase ? 'Bill From' : 'Bill To'} changeDisabled={creditNote || (purchase && isEdit)} onSettings={() => setQuickSettingsSection('party')}
          error={liveEnabled && live.attempted && !party ? 'Choose a party.' : undefined}
          address={creditEditor || (purchase && isEdit) ? posted?.partyAddressSnapshot : partyProfile.data?.address}
          details={<>
            {partyProfile.data?.archivedAt && <p role="alert" className="text-sm text-danger">This party is archived. Choose an active party.</p>}
            {(partyProfile.isError || partyProfile.isPaused) && <p role="alert">Could not load billing and shipping details. <Button type="button" onClick={() => { void partyProfile.refetch() }}>Retry</Button></p>}
            {initialOrder && party?.id === initialOrder.id && <p className="whitespace-pre-line text-sm"><span className="text-ink-muted">Address: </span>{formatShopperDeliveryAddress(initialOrder.recipient)}</p>}
          </>}
          picker={{ open: pickerOpen, search, rows: parties.data ?? [], pending: parties.isPending || query !== search.trim(),
            failed: parties.isError || parties.isPaused, onRetry: () => { void parties.refetch() },
            onOpen: openPartyPicker, onClose: () => setPickerOpen(false), onSearch: setSearch,
            onSelect: row => { setParty(row); setShippingChoice(undefined); setChangingShipping(false) },
            onCreate: partyIntegration?.canWrite ? () => setCreatingParty(true) : undefined }} />
      } shipping={!purchase && (party || isEdit) && <VoucherEditorSection heading="Ship To"
          actions={<Button type="button" className={button + ' enabled:cursor-pointer'} disabled={!!onlineSource || !shipping?.addresses.length} title={onlineSource ? "Checkout shipping is preserved on the linked invoice" : undefined}
            aria-expanded={changingShipping} onClick={() => setChangingShipping(open => !open)}>Change Shipping Address</Button>}>
          <div className="space-y-2 p-3">
            <h3 className="text-base font-semibold text-ink">{address?.name ?? party?.name ?? '—'}</h3>
            {party?.phone && <p className="text-sm"><span className="text-ink-muted">Phone Number </span>{party.phone}</p>}
            {address && <p className="whitespace-pre-line text-sm">{[address.address, address.city, address.pincode].filter(Boolean).join(', ')}</p>}
            {!address && initialOrder && party?.id === initialOrder.id && <p className="whitespace-pre-line text-sm"><span className="text-ink-muted">Address: </span>{formatShopperDeliveryAddress(initialOrder.recipient)}</p>}
            {changingShipping && <FormSelect className={field} aria-label="Shipping address" value={address && 'id' in address ? address.id : ''} onChange={event => {
              setShippingChoice(event.target.value)
              setChangingShipping(false)
            }}><option value="">Use billing address</option>{shipping?.addresses.map(row => <option key={row.id} value={row.id}>{row.name} · {row.address}</option>)}</FormSelect>}
          </div>
        </VoucherEditorSection>} details={
        <VoucherEditorSection heading="Invoice Details" actions={<div className="flex items-center gap-2">
              {!creditNote && !purchase && <label className="flex items-center gap-2 font-normal"><FormInput type="checkbox" role="switch" disabled /> Repeat this Invoice</label>}
              <SettingsButton label="Invoice detail settings" onClick={() => setQuickSettingsSection('invoice')} />
            </div>}>
          <div className="grid grid-cols-2 items-start gap-3 p-3">
            <label className="grid gap-1 text-sm">{documentLabel} No.{(creditEditor?.automatic || (liveEnabled && liveActions?.numbering==='automatic')) ? <span className={field}>Assigned when saved</span> : creditEditor ? <span className="voucher-sequence-control"><span className="voucher-sequence-prefix">{creditEditor.prefix ?? '—'}</span><FormInput className={field + " voucher-sequence-input"} aria-label={purchase ? 'Debit note sequence' : 'Credit note sequence'} inputMode="numeric" maxLength={12} value={creditEditor.serial} onChange={event => creditEditor.setSerial(event.target.value)} /></span> : liveEnabled ? <><span className="voucher-sequence-control"><span className="voucher-sequence-prefix" title={prefix}>{prefix ?? '—'}</span><FormInput className={field + " voucher-sequence-input"} aria-label={purchase ? 'Purchase invoice sequence' : 'Invoice sequence'} inputMode="numeric" maxLength={12} disabled={live.busy || live.uncertain} value={live.serial} onChange={event => live.setSerial(event.target.value)} aria-invalid={live.attempted && !/^[0-9]+$/.test(live.serial)} /></span><small>Enter the next unused sequence for this device series.</small></> : <FormInput className={field} readOnly placeholder="—" value={invoiceNumber} />}</label>
            <label className="grid gap-1 text-sm">{documentLabel} Date<FormInput className={field} type="date" disabled={purchase && isEdit} max={new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())} aria-invalid={liveEnabled && live.attempted && !invoiceDate} value={invoiceDate} onChange={event => setInvoiceDate(event.target.value)} /></label>
            {purchase && !creditNote && <label className="grid gap-1 text-sm">Original Invoice No.
              <FormInput className={field} disabled placeholder="Original Invoice No." aria-description="Supplier invoice numbers cannot be saved through the current transaction API." title="Supplier invoice numbers are unavailable on posted purchase invoices." />
            </label>}
            {creditNote ? <label className="col-span-2 grid gap-1 text-sm">Link to Invoice
              <FormInput className={field} readOnly value={posted?.number ?? ''} /></label> : paymentTerms === null
              ? <Button type="button" className={add + ' col-span-2 min-h-10 cursor-pointer'} onClick={() => setPaymentTerms(String(purchase ? partyProfile.data?.creditPeriodDays ?? 30 : 30))} disabled={purchase && isEdit}>+ Add Due Date</Button>
              : <div className="relative col-span-2 grid grid-cols-2 gap-3 rounded border border-dashed border-border p-2">
                <IconButton type="button" aria-label="Remove due date" disabled={purchase && isEdit} className="absolute -top-2 -right-2 cursor-pointer rounded-full bg-white text-ink-muted" onClick={() => setPaymentTerms(null)}><CircleX size={17} /></IconButton>
                <label className="grid min-w-0 gap-1 text-sm">Payment Terms
                  <span className="flex overflow-hidden rounded border border-border">
                    <FormInput className="min-h-9 min-w-0 flex-1 px-3" inputMode="numeric" disabled={purchase && isEdit} maxLength={4} value={paymentTerms} onChange={event => setPaymentTerms(event.target.value.replace(/\D/g, ''))} />
                    <span className="flex items-center bg-bg px-2">Days</span>
                  </span>
                </label>
                <label className="grid min-w-0 gap-1 text-sm">Due Date
                  <FormInput className={field} type="date" min={invoiceDate} disabled={purchase && isEdit} value={dueDate} onChange={event => {
                    const value = event.target.value
                    if (!value) setPaymentTerms('')
                    else if (invoiceDate) {
                      const days = (Date.parse(value) - Date.parse(invoiceDate)) / 86_400_000
                      if (days >= 0 && days <= 9999) setPaymentTerms(String(days))
                    }
                  }} />
                </label>
              </div>}
          </div>
        </VoucherEditorSection>
      } />
      <div className="overflow-x-auto">
        <WorkspaceTable
          embedded
          tableClassName="w-full min-w-[920px] table-fixed border-collapse text-left text-sm"
          headClassName="bg-surface-sunken text-xs uppercase text-ink-muted"
          header={<tr>{columns.map(label => <th key={label} className={'border-r border-b border-border px-3 py-3 ' + (label === 'No' ? 'w-12' : label === 'Items' ? 'w-[22%]' : '')}>{label}</th>)}
          <th className="w-12 border-b border-border text-center"><SettingsButton label="Item column settings" onClick={() => setQuickSettingsSection('items')} /></th></tr>}
          footClassName="border-y border-border bg-surface-sunken text-right"
          footer={<tr><th colSpan={6} className="px-3 py-3">{liveEnabled ? purchase ? live.current ? 'Subtotal' : 'Estimate (preview for final totals)' : 'Catalogue estimate (preview for final taxes and pricing)' : creditEditor ? 'Original subtotal' : 'Subtotal'}</th><td className="px-3">{formatQty(lines.reduce((sum, line) => sum + line.quantity, savedLines.reduce((sum, line) => sum + line.quantity, 0)))}</td><td /><td className="px-3">{displayedDiscount === null ? '—' : formatINR(displayedDiscount)}</td><td className="px-3">{displayedTax === null ? '—' : formatINR(displayedTax)}</td><td colSpan={2} className="px-3">{(subtotal === null ? 'Estimate unavailable' : formatINR(subtotal))}</td></tr>}
        >
          {savedLines.map((line, index) => <tr key={line.id} className="border-b border-border text-sm [&>td]:border-r [&>td]:border-border [&>td]:p-2 [&>td]:align-top">
            <td className="text-center">{index + 1}</td>
            <td>{line.name}{creditEditor?.lineDetails(line.id)}<FormTextarea rows={2} className={field + ' mt-2 py-2'} aria-label={'Description for ' + line.name} placeholder="Enter Description (optional)"
              disabled={liveEnabled || !!creditEditor || (purchase && isEdit)} title={liveEnabled || creditEditor ? 'Line descriptions are not supported by the posting API' : undefined} value={lineDetails[line.id]?.description ?? ''} onChange={event => {
                const description = event.target.value
                setLineDetails(details => ({ ...details, [line.id]: { ...details[line.id], description } }))
              }} /></td>
            <td><FormInput className={field} disabled={liveEnabled || !!creditEditor || (purchase && isEdit)} title="HSN is taken from the saved item" aria-label={'HSN for ' + line.name} value={lineDetails[line.id]?.hsn ?? line.hsn ?? ''} onChange={event => {
              const hsn = event.target.value
              setLineDetails(details => ({ ...details, [line.id]: { ...details[line.id], hsn } }))
            }} /></td>
            <InvoiceBatchCells batches={purchase ? line.batches : undefined} />
            <td>{creditEditor ? <label className="grid gap-1"><FormInput aria-label={'Return quantity for ' + line.name} className={field} inputMode="decimal" value={creditEditor.quantities[line.id] ?? ''} onChange={event => creditEditor.setQuantity(line.id, event.target.value)} /><small>{line.unit} · Original: {formatQty(line.quantity)}</small></label> : <LineValue label="Quantity" value={formatQty(line.quantity)} suffix={line.unit} />}</td>
            <td><LineValue label="Price per item" prefix="₹" value={formatScaledInteger(line.price, 2)} /></td>
            <td><LineValue label="Discount amount" prefix="₹" value={formatScaledInteger(line.discount, 2)} /></td>
            <td><LineValue label="GST rate" value={line.rate ? `GST ${line.rate / 100}%` : 'None'} /></td>
            <td><LineValue label="Line amount" prefix="₹" value={formatScaledInteger(line.total, 2)} /></td>
            <td><IconButton type="button" className="cursor-pointer text-danger" aria-label={'Remove ' + line.name} disabled={purchase && isEdit} onClick={() => { if (creditEditor) creditEditor.setQuantity(line.id, '0'); setRemoved(ids => [...ids, line.id]) }}><CircleX size={16} /></IconButton></td>
          </tr>)}{lines.map(({ item, quantity, batches }, index) => <tr key={item.id} className="border-b border-border text-sm [&>td]:border-r [&>td]:border-border [&>td]:p-2 [&>td]:align-top">
            <td className="text-center">{savedLines.length + index + 1}</td>
            <td><div className="mb-2">{item.name}</div>
              <FormTextarea rows={2} className={field + ' py-2'} aria-label={'Description for ' + item.name} placeholder="Enter Description (optional)"
                disabled={liveEnabled || !!creditEditor || (purchase && isEdit)} title={liveEnabled || creditEditor ? 'Line descriptions are not supported by the posting API' : undefined} value={lineDetails[item.id]?.description ?? ''} onChange={event => {
                  const description = event.target.value
                  setLineDetails(details => ({ ...details, [item.id]: { ...details[item.id], description } }))
                }} /></td>
            <td><FormInput className={field} disabled={liveEnabled || !!creditEditor || (purchase && isEdit)} title="HSN is taken from the saved item" aria-label={'HSN for ' + item.name} value={lineDetails[item.id]?.hsn ?? item.hsn ?? ''} onChange={event => {
              const hsn = event.target.value
              setLineDetails(details => ({ ...details, [item.id]: { ...details[item.id], hsn } }))
            }} /></td>
            <InvoiceBatchCells batches={batches} />
            <td><LineValue label="Allocated primary quantity" value={formatQty(quantity)} suffix={item.unit} />{liveEnabled && item.alternativeUnit && <><label className="grid gap-1 text-xs">{purchase ? 'Purchase unit' : 'Selling unit'}<FormSelect className={field} aria-label={(purchase ? 'Purchase unit' : 'Selling unit') + ' for ' + item.name} value={overrides[item.id]?.unit ?? ''} onChange={event => setOverrides(rows => ({ ...rows, [item.id]: { ...rows[item.id], unit: event.target.value, quantity: '' } }))}><option value="">{item.unit} (primary)</option><option value={item.alternativeUnit.unit}>{item.alternativeUnit.unit}</option></FormSelect></label>{overrides[item.id]?.unit && <label className="grid gap-1 text-xs">{purchase ? 'Purchase quantity' : 'Selling quantity'}<FormInput className={field} aria-label={(purchase ? 'Purchase quantity' : 'Selling quantity') + ' for ' + item.name} inputMode="decimal" value={overrides[item.id]?.quantity ?? ''} onChange={event => setOverrides(rows => ({ ...rows, [item.id]: { ...rows[item.id], quantity: event.target.value } }))} aria-invalid={live.attempted && !!invoiceUnitIssue(overrides[item.id]?.quantity ?? '', item.alternativeUnit.primaryQtyMilli, quantity, item.name)} /><small>Must match the {purchase ? 'received' : 'allocated'} primary stock. Automatic prices convert on preview.</small></label>}</>}</td>
            <td><LineValue validate={live.attempted} label={'Price per item for ' + item.name} prefix="₹" value={overrides[item.id]?.rate ?? formatScaledInteger(purchaseLineAmounts?.[index]?.ratePaise ?? itemPrice(item), 2)} onChange={liveEnabled ? value => setOverrides(rows => ({ ...rows, [item.id]: { ...rows[item.id], rate: value } })) : undefined} />{liveEnabled && <><label className="text-xs">Price tax mode<FormSelect aria-label={'Price tax mode for ' + item.name} className={field} value={overrides[item.id]?.inclusive === undefined ? 'auto' : String(overrides[item.id]?.inclusive)} onChange={event => setOverrides(rows => { const { inclusive, ...rest } = rows[item.id] ?? {}; return { ...rows, [item.id]: event.target.value === 'auto' ? rest : { ...rest, inclusive: event.target.value === 'true' } } })}><option value="auto">Auto</option><option value="true">Tax inclusive</option><option value="false">Tax exclusive</option></FormSelect></label><Button type="button" className="text-xs underline" onClick={() => setOverrides(rows => { const { rate, discount, gst, inclusive, ...selection } = rows[item.id] ?? {}; return { ...rows, [item.id]: selection } })}>Use automatic price</Button></>}</td>
            <td><LineValue validate={live.attempted} label={'Discount amount for ' + item.name} prefix="₹" value={overrides[item.id]?.discount ?? '0'} onChange={liveEnabled ? value => setOverrides(rows => ({ ...rows, [item.id]: { ...rows[item.id], discount: value } })) : undefined} /></td>
            <td><LineValue validate={live.attempted} label={'GST rate for ' + item.name} suffix="%" value={overrides[item.id]?.gst ?? formatScaledInteger(item.gstRateBp, 2)} onChange={liveEnabled ? value => setOverrides(rows => ({ ...rows, [item.id]: { ...rows[item.id], gst: value } })) : undefined} /></td>
            <td><LineValue label="Line amount" prefix="₹" value={lineTotals[index] === null ? 'Unavailable' : formatScaledInteger(lineTotals[index]!, 2)} /></td>
            <td className="text-center"><IconButton type="button" className="cursor-pointer text-danger" aria-label={'Remove ' + item.name} onClick={() => {
              setLines(rows => rows.filter(row => row.item.id !== item.id))
              setLineDetails(details => {
                const next = { ...details }
                delete next[item.id]
                return next
              })
            }}><CircleX size={16} /></IconButton></td>
          </tr>)}{!creditNote && !(purchase && isEdit) && <tr><td colSpan={12} className="p-3">
            <VoucherItemActions onAdd={() => { setScanMode(false); setItemPickerOpen(true) }} onScan={() => { setScanMode(true); setItemPickerOpen(true) }} />
          </td></tr>}
        </WorkspaceTable>
        {liveEnabled && live.current && <div className="mt-3 grid gap-2 border border-border p-3"><p>Taxable amount: {formatINR(live.current.invoice.totals.taxablePaise)}</p><p>CGST: {formatINR(live.current.invoice.totals.cgstPaise)} · SGST: {formatINR(live.current.invoice.totals.sgstPaise)} · IGST: {formatINR(live.current.invoice.totals.igstPaise)} · Cess: {formatINR(live.current.invoice.totals.cessPaise)}</p><p>Round off: {formatINR(live.current.invoice.totals.roundOffPaise)}</p>{live.current.invoice.note && <p className="whitespace-pre-line">{live.current.invoice.note}</p>}{live.current.settings.terms && <p className="whitespace-pre-line">Terms: {live.current.settings.terms}</p>}{live.current.warnings.map((warning, index) => <p key={index}>{warning}</p>)}{live.current.issues.map((issue, index) => <p role="alert" key={index}>{issue.message}</p>)}</div>}
      </div>
      {liveEnabled ? live.footer : <InvoiceFooterFields readOnlyPurchase={purchase && isEdit} debitNote={purchase && creditNote} creditNoteInput={creditEditor ? { note: creditEditor.note, onNote: creditEditor.setNote } : undefined} scope={partyScope} loadBankAccounts={loadBankAccounts} posted={isEdit ? posted : undefined} previewQuote={initialOrder ? calculateStorefrontQuote(initialOrder.quote.lines.filter(line => !removed.includes(line.itemId)), { minimumOrderPaise: 0, deliveryChargePaise: initialOrder.quote.deliveryPaise, freeDeliveryEnabled: false, freeDeliveryMinimumPaise: 0 }) : undefined} creditTotals={creditEditor && posted ? posted.totals : creditNote ? {
        taxablePaise: savedLines.reduce((sum, line) => sum + line.total - line.tax, 0), totalPaise: subtotal ?? 0,
      } : undefined} />}
    </VoucherEditorPanel>
    <VoucherEditorPanel modeId={modeId} mode="preview" aria-labelledby={undefined} aria-label="Invoice preview" hidden={!preview}>
      {preview && <article className="mx-auto min-w-[660px] max-w-4xl bg-white p-6 text-sm text-ink md:p-9">
        <p className="mb-4">{documentLabel.toUpperCase()} <span className="ml-2 rounded border border-border px-1 text-xs text-ink-muted">PREVIEW</span></p>
        {onlineSource && live.current && <OnlineInvoiceReview original={liveActions!.onlineQuote!} preview={live.current} reviewed={live.reviewed} onReview={live.setReviewed} disabled={live.busy || live.uncertain}/>}
        <div className="grid grid-cols-2 border border-ink">
          <strong className="border-r border-ink p-4">{businessName}</strong>
          <dl className="grid grid-cols-2 gap-2 p-4 text-center text-xs">
            <div><dt className="font-semibold">{documentLabel} No.</dt><dd>{(creditEditor?.automatic || (liveEnabled && liveActions?.numbering==='automatic')) ? 'Assigned when saved' : creditEditor?.prefix && creditEditor.serial ? creditEditor.prefix + creditEditor.serial.padStart(4, '0') : liveEnabled && prefix && live.serial ? prefix + live.serial.padStart(4, '0') : invoiceNumber || '—'}</dd></div>
            <div><dt className="font-semibold">{documentLabel} Date</dt><dd>{invoiceDate ? new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' }).format(new Date(invoiceDate)) : '—'}</dd></div>
            {dueDate && <div className="col-span-2"><dt className="font-semibold">Due Date</dt><dd>{new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' }).format(new Date(dueDate))}</dd></div>}
          </dl>
          <div className="col-span-2 border-t border-ink p-3"><div className="text-xs">{purchase ? 'BILL FROM' : 'BILL TO'}</div><strong>{party?.name ?? '—'}</strong>
            {(live.current?.invoice.partyAddressSnapshot ?? (party?.id === posted?.partyId ? posted?.partyAddressSnapshot : null)) && <p className="whitespace-pre-line">{live.current?.invoice.partyAddressSnapshot ?? posted?.partyAddressSnapshot}</p>}
          </div>
        </div>
        <WorkspaceTable
          embedded
          tableClassName="w-full border-collapse text-left [&_td]:border [&_td]:border-ink [&_td]:p-2 [&_td]:align-top [&_th]:border [&_th]:border-ink [&_th]:p-2"
          headClassName="bg-amber-50"
          header={<tr>{['No.', 'Items', 'HSN', 'Quantity', 'Price/Item', 'Discount', 'Total', 'Batch No.', 'Exp. Date', 'Mfg Date'].map(label => <th key={label} scope="col">{label}</th>)}</tr>}
          footClassName="bg-amber-50"
          footer={<tr><th colSpan={6}>{creditEditor ? 'Original total' : 'Total'}</th><td>{formatINR(liveEnabled ? live.current?.invoice.totals.totalPaise ?? 0 : subtotal ?? 0)}</td><td colSpan={3} /></tr>}
        >
          {(liveEnabled && live.current ? live.current.invoice.lines.map(line => ({ id: line.id, name: line.nameSnapshot, hsn: line.hsnSnapshot, quantity: line.qtyMilli, unit: line.unitSnapshot, price: line.ratePaise, discount: line.discountPaise, total: line.totalPaise })) : [...previewSavedLines, ...lines.map(({ item, quantity }) => ({
            id: item.id, name: item.name, hsn: item.hsn, quantity, unit: item.unit, price: itemPrice(item),
            discount: 0, total: safeLineEstimate(itemPrice(item), quantity),
          }))]).map((line, index) => <tr key={line.id}>
            <td>{index + 1}</td><td>{line.name}{lineDetails[line.id]?.description && <small className="block whitespace-pre-line">{lineDetails[line.id]?.description}</small>}</td>
            <td>{(lineDetails[line.id]?.hsn ?? line.hsn) || '—'}</td><td>{formatQty(line.quantity)} {line.unit}</td>
            <td>{formatINR(line.price)}</td><td>{formatINR(line.discount)}</td><td>{(line.total === null ? 'Unavailable' : formatINR(line.total))}</td><td>{live.current?.invoice.lines[index]?.batchSnapshots?.map(batch => batch.number).join(', ')}</td><td>{live.current?.invoice.lines[index]?.batchSnapshots?.map(batch => batch.expiresOn).filter(Boolean).join(', ')}</td><td>{live.current?.invoice.lines[index]?.batchSnapshots?.map(batch => batch.manufacturedOn).filter(Boolean).join(', ')}</td>
          </tr>)}
            <tr aria-hidden="true" className="h-64">{columns.slice(0, 10).map(column => <td key={column} />)}</tr>
        </WorkspaceTable>
        {liveEnabled && live.current && <div className="mt-3 grid gap-2 border border-border p-3"><p>Taxable: {formatINR(live.current.invoice.totals.taxablePaise)} · Round off: {formatINR(live.current.invoice.totals.roundOffPaise)}</p>{live.current.invoice.note && <p className="whitespace-pre-line">{live.current.invoice.note}</p>}{live.current.settings.terms && <p className="whitespace-pre-line">Terms: {live.current.settings.terms}</p>}</div>}
        {taxInvoice && <WorkspaceTable
          embedded
          tableClassName="mt-3 w-full border-collapse text-center [&_td]:border [&_td]:border-ink [&_td]:p-2 [&_th]:border [&_th]:border-ink [&_th]:p-2"
          headClassName="bg-amber-50"
          header={<tr><th>HSN/SAC</th><th>Taxable Value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Cess</th><th>Total Tax Amount</th></tr>}
        >
          {taxInvoice.lines.filter(line => !removed.includes(line.id)).map(line => <tr key={line.id}>
            <td>{(lineDetails[line.id]?.hsn ?? line.hsnSnapshot) || '—'}</td><td>{formatINR(line.taxablePaise)}</td>
            <td>{formatINR(line.cgstPaise)}</td><td>{formatINR(line.sgstPaise)}</td><td>{formatINR(line.igstPaise)}</td><td>{formatINR(line.cessPaise)}</td>
            <td>{formatINR(line.cgstPaise + line.sgstPaise + line.igstPaise + line.cessPaise)}</td>
          </tr>)}
        </WorkspaceTable>}
      </article>}
    </VoucherEditorPanel>
    {creatingParty && <CreatePartyDialog onSave={createParty} onClose={() => setCreatingParty(false)} />}
    {phoneUpload && <PurchasePhoneUpload onClose={() => setPhoneUpload(false)} />}
    {itemPickerOpen && <InvoiceItemPicker purchase={purchase} scanMode={scanMode} scope={partyScope} loadItems={loadItems} loadGodowns={loadGodowns} {...(pagedItems !== undefined && { pagedItems })} initial={lines} showPurchasePrice={showPurchasePrice} renderCreateItem={renderCreateItem}
      onClose={() => setItemPickerOpen(false)} onConfirm={selection => { setLines(selection); setItemPickerOpen(false) }} />}
    {quickSettingsSection && <InvoiceQuickSettings initialSection={quickSettingsSection} documentName={purchase ? 'Purchase Invoice' : 'Invoice'} showPurchasePrice={showPurchasePrice} onClose={() => setQuickSettingsSection(null)} />}
    <KeyboardShortcuts enabled={!creatingParty && !itemPickerOpen && !quickSettingsSection && !phoneUpload} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen(open => !open)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </VoucherEditorLayout></UnsavedDraftScope>
}

function InvoiceBatchCells({ batches }: { batches: readonly InvoiceBatchDetails[] | undefined }) {
  return <>{(['number', 'expiresOn', 'manufacturedOn'] as const).map(field =>
    <td key={field}>{batches?.map(batch => <span className="block" key={batch.batchId}>{batch[field] ?? '—'}</span>)}</td>
  )}</>
}

function LineValue({ label, value, prefix, suffix, onChange, validate = false }: { label: string; value: string; prefix?: string; suffix?: string; onChange?: ((value: string) => void) | undefined; validate?: boolean }) {
  const errorId = useId()
  const numeric = parseExactScaledDecimal(value, 2)
  const invalid = !!onChange && validate && (numeric === null || numeric < 0 || (suffix === '%' && numeric > 10000))
  return <><div className="flex min-h-9 min-w-0 items-stretch overflow-hidden rounded border border-border">
    {prefix && <span className="grid place-items-center bg-bg px-1.5">{prefix}</span>}
    <FormInput aria-label={label} aria-invalid={invalid} aria-describedby={invalid ? errorId : undefined} className="min-w-0 flex-1 px-1.5" inputMode="decimal" readOnly={!onChange} value={value} onChange={event => onChange?.(event.target.value)} />
    {suffix && <span className="grid place-items-center bg-bg px-1.5">{suffix}</span>}
  </div>{invalid && <small id={errorId} className="text-danger">Enter a non-negative value with at most 2 decimal places{suffix === '%' ? ' (maximum 100%)' : ''}.</small>}</>
}

function invoiceInputValue(text: string, places: number) {
  // Keep incomplete/invalid text in the UI; shared transport validation rejects it on submit.
  return parseExactScaledDecimal(text, places) ?? Number.NaN
}

function sumInvoiceEstimate(amounts: (number | null)[]) {
  try {
    return amounts.every(amount => amount !== null) ? sumPaise(amounts) : null
  } catch {
    return null
  }
}

function safeLineEstimate(ratePaise: number, qtyMilli: number): number | null {
  try { return mulDiv(ratePaise, qtyMilli, QTY_SCALE) } catch { return null }
}
