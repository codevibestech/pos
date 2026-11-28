import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, CircleX, Eye, FilePenLine, Keyboard, ScanBarcode, Settings } from 'lucide-react'
import { formatShopperDeliveryAddress, type BankAccount, type PartyProfile, type PostedTransaction, type OnlineOrder } from '@pos/contracts'
import { sampleInvoices } from './SalesInvoices.tsx'
import { Link } from 'react-router-dom'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import { SALES_INVOICES_PATH } from './routes.ts'
import CreatePartyDialog from '../parties/CreatePartyDialog.tsx'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { InvoiceFooterFields } from './InvoiceFooterFields.tsx'
import { InvoiceQuickSettings, type InvoiceQuickSettingsSection } from './InvoiceQuickSettings.tsx'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import { InvoiceItemPicker, type InvoiceItemCatalog, type InvoiceItemSelection, type InvoiceGodown } from './InvoiceItemPicker.tsx'
import { formatINR, formatQty, formatScaledInteger, mulDiv, QTY_SCALE, calculateStorefrontQuote } from '@pos/domain'
import { workspaceReadPolicy } from '../readPolicy.ts'

const button = workspaceButton
const add = 'rounded border border-dashed border-current text-sm text-primary-deep'
const field = workspaceField + ' w-full'
const sectionHeader = 'flex min-h-10 items-center justify-between border-b border-border px-3 text-xs font-semibold text-ink-muted'
const columns = ['No', 'Items', 'HSN', 'Batch No.', 'Exp. Date', 'Mfg Date', 'Qty', 'Price/Item (₹)', 'Discount', 'Tax', 'Amount (₹)']

function SettingsButton({ label, onClick }: { label: string; onClick?: () => void }) {
  return <button className={button + ' px-2 enabled:cursor-pointer'} type="button" aria-label={label} disabled={!onClick} onClick={onClick}><Settings size={16} /></button>
}

type InvoiceParty = { id: string; name: string; phone: string | null }

export function CreateSalesInvoiceView({ businessName, partyScope, loadParties, loadParty, loadBankAccounts, loadItems, loadGodowns, showPurchasePrice, renderCreateItem, invoiceId, posted, duplicate = false, creditNote = false, initialOrder, initialParty, backHref = SALES_INVOICES_PATH }: {
  initialParty?: PartyProfile | undefined
  initialOrder?: OnlineOrder
  backHref?: string
  creditNote?: boolean
  duplicate?: boolean
  businessName: string
  invoiceId?: string | undefined
  posted?: PostedTransaction | undefined
  partyScope: string
  loadParties: (search: string) => Promise<InvoiceParty[]>
  loadParty: (id: string) => Promise<PartyProfile>
  loadBankAccounts: () => Promise<BankAccount[]>
  loadItems: () => Promise<InvoiceItemCatalog>
  loadGodowns: (itemId: string) => Promise<InvoiceGodown[]>
  showPurchasePrice: boolean
  renderCreateItem?: ((onClose: () => void) => ReactNode) | undefined
}) {
  const sample = sampleInvoices.find(row => 'sample-' + row.number === invoiceId)
  const isEdit = !!invoiceId && !duplicate && !creditNote
  const invoiceNumber = isEdit ? posted?.number ?? sample?.number ?? '' : ''
  const title = creditNote ? 'Create Credit Note' : isEdit ? 'Update Sales Invoice' : 'Create Sales Invoice'
  const documentLabel = creditNote ? 'Credit Note' : 'Sales Invoice'
  const [removed, setRemoved] = useState<string[]>([])
  const [preview, setPreview] = useState(false)
  const [quickSettingsSection, setQuickSettingsSection] = useState<InvoiceQuickSettingsSection | null>(null)
  const savedLines = (posted?.lines.map(line => ({
    id: line.id, name: line.nameSnapshot, hsn: line.hsnSnapshot, unit: line.unitSnapshot, quantity: line.qtyMilli,
    price: line.ratePaise, discount: line.discountPaise, rate: line.gstRateBp, total: line.totalPaise,
    tax: line.cgstPaise + line.sgstPaise + line.igstPaise + line.cessPaise,
  })) ?? initialOrder?.quote.lines.map(line => ({ id: line.itemId, name: line.name, hsn: null, unit: line.unit, quantity: line.qtyMilli, price: line.ratePaise, discount: 0, rate: line.gstRateBp, tax: line.taxPaise, total: line.totalPaise })) ?? (sample ? [{ id: invoiceId!, name: 'Sample Item', hsn: null, unit: 'PCS', quantity: QTY_SCALE, price: sample.totalPaise, discount: 0, rate: 0, tax: 0, total: sample.totalPaise }] : []))
    .filter(line => !removed.includes(line.id))
  const { createParty, partyIntegration } = useWorkspaceUI()
  const [creatingParty, setCreatingParty] = useState(false)
  const [itemPickerOpen, setItemPickerOpen] = useState(false)
  const [scanMode, setScanMode] = useState(false)
  const [lines, setLines] = useState<InvoiceItemSelection[]>([])
  const [lineDetails, setLineDetails] = useState<Record<string, { description?: string; hsn?: string }>>({})
  const subtotal = lines.reduce((sum, line) => sum + mulDiv(line.item.salePricePaise, line.quantity, QTY_SCALE), savedLines.reduce((sum, line) => sum + line.total, 0))
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [invoiceDate, setInvoiceDate] = useState(() => (isEdit ? posted?.date : undefined) ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  const [paymentTerms, setPaymentTerms] = useState<string | null>(() => isEdit && posted?.dueDate
    ? String((Date.parse(posted.dueDate) - Date.parse(posted.date)) / 86_400_000) : null)
  const dueDate = invoiceDate && paymentTerms ? (() => {
    const date = new Date(invoiceDate)
    date.setUTCDate(date.getUTCDate() + Number(paymentTerms))
    return date.toISOString().slice(0, 10)
  })() : ''
  const [pickerOpen, setPickerOpen] = useState(false)
  const [party, setParty] = useState<InvoiceParty | null>(() => posted
    ? { id: posted.partyId, name: posted.partyNameSnapshot, phone: null }
    : initialParty ? { id: initialParty.id, name: initialParty.name, phone: initialParty.phone }
    : initialOrder ? { id: initialOrder.id, name: initialOrder.recipient.name, phone: initialOrder.phone } : sample ? { id: invoiceId!, name: sample.party, phone: null } : null)
  const [shippingChoice, setShippingChoice] = useState<string>()
  const [changingShipping, setChangingShipping] = useState(false)
  const partyProfile = useQuery({
    ...workspaceReadPolicy,
    ...(initialParty && party?.id === initialParty.id ? { initialData: initialParty } : {}),
    queryKey: ['invoice-party-profile', partyScope, party?.id],
    enabled: !!party && party.id !== invoiceId && party.id !== initialOrder?.id && !isEdit,
    queryFn: () => loadParty(party!.id),
  })
  const shipping = partyProfile.data?.shipping
  const address = shipping?.addresses.find(row => row.id === (shippingChoice ?? shipping.defaultAddressId))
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
  return <section className="flex h-dvh flex-col gap-2 p-2 text-ink-body" aria-labelledby="create-sales-invoice-title">
    <header className="grid shrink-0 items-center gap-3 rounded-lg border border-border bg-white p-3 shadow-sm xl:grid-cols-[1fr_auto_1fr]">
      <div className="flex items-center gap-4">
        <Link className={button} to={backHref}><ArrowLeft size={16} /> Exit</Link>
        <h1 id="create-sales-invoice-title" className="text-lg font-semibold text-ink">{title}</h1>
      </div>
      <div className="flex w-fit rounded-lg bg-bg p-0.5 text-sm">
        <button type="button" aria-pressed={!preview} className={'inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 ' + (!preview ? 'bg-white font-medium text-primary-deep' : 'text-ink-muted')} onClick={() => setPreview(false)}><FilePenLine size={16} /> Edit Mode</button>
        <button type="button" aria-pressed={preview} className={'inline-flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 ' + (preview ? 'bg-white font-medium text-primary-deep' : 'text-ink-muted')} onClick={() => setPreview(true)}><Eye size={16} /> Preview Mode</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 xl:justify-end">
        <SettingsButton label="Quick Settings" onClick={() => setQuickSettingsSection('invoice')} />
        {!isEdit && <button type="button" disabled className={button + ' bg-bg'}>Save &amp; New</button>}
        <button type="button" disabled className={button + ' border-primary bg-primary text-white'} title={isEdit ? 'Updating posted invoices is unavailable' : undefined}>{isEdit ? title : 'Save'}</button>
        <button type="button" className={button} aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(true)}><Keyboard size={17} /></button>
      </div>
    </header>
    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-white shadow-sm" hidden={preview}>
      <div className={'grid border-b border-border ' + (party || isEdit ? 'md:grid-cols-[3fr_3fr_4fr]' : 'md:grid-cols-[3fr_2fr]')}>
        <section className="border-b border-border md:border-r md:border-b-0">
          <header className={sectionHeader}>Bill To <div className="flex flex-wrap items-center gap-2">
            {party && <button type="button" disabled={creditNote} className={button + ' enabled:cursor-pointer'} onClick={openPartyPicker}>Change Party</button>}
            <SettingsButton label="Billing settings" onClick={() => setQuickSettingsSection('party')} />
          </div></header>
          <div className="relative p-3" onBlur={event => {
            if (!event.currentTarget.contains(event.relatedTarget)) setPickerOpen(false)
          }} onKeyDown={event => {
            if (event.key === 'Escape' && pickerOpen) {
              event.preventDefault()
              setPickerOpen(false)
            }
          }}>
            {pickerOpen ? <>
              <div className="flex items-center rounded border border-primary bg-white pr-3">
                <input autoFocus className="min-h-9 min-w-0 flex-1 px-3 text-sm outline-none" aria-label="Search party by name or number"
                  placeholder="Search party by name or number" value={search} onChange={event => setSearch(event.target.value)} />
                <ChevronDown size={16} aria-hidden="true" />
              </div>
              <div className="absolute inset-x-3 top-full z-10 -mt-3 rounded border border-border bg-white text-sm shadow-lg">
                <div className="flex justify-between bg-surface-sunken px-3 py-2 text-xs"><span>Party Name</span><span>Balance</span></div>
                <div className="max-h-64 overflow-y-auto">
                  {parties.isError ? <p className="p-3">Could not load parties. <button type="button" className="underline" onClick={() => { void parties.refetch() }}>Retry</button></p>
                    : parties.isPending || query !== search.trim() ? <p className="p-3" role="status">Searching parties…</p>
                    : !parties.data?.length ? <p className="p-3">No parties found.</p>
                    : parties.data.map(row => <button type="button" key={row.id} className="flex w-full cursor-pointer items-center justify-between border-b border-border px-3 py-3 text-left hover:bg-primary/5 focus-visible:bg-primary/5"
                      onClick={() => { setParty(row); setShippingChoice(undefined); setChangingShipping(false); setPickerOpen(false) }}>
                      <span>{row.name}{row.phone && <small className="ml-2 text-ink-muted">{row.phone}</small>}</span><span aria-label="Balance unavailable">—</span>
                    </button>)}
                </div>
                {partyIntegration?.canWrite && <div className="p-2">
                  <button type="button" title="Shift + Y" className={add + ' grid min-h-9 w-full cursor-pointer place-items-center'}
                    onClick={() => { setPickerOpen(false); setCreatingParty(true) }}>+ Create Party</button>
                </div>}
              </div>
            </> : party ? <div className="min-h-32 space-y-2">
              <h3 className="text-base font-semibold text-ink">{party.name}</h3>
              {initialOrder && party.id === initialOrder.id && <p className="whitespace-pre-line text-sm"><span className="text-ink-muted">Address: </span>{formatShopperDeliveryAddress(initialOrder.recipient)}</p>}
              {party.phone && <p className="text-sm"><span className="text-ink-muted">Phone Number </span>{party.phone}</p>}
            </div> : <button type="button" className={add + ' h-36 w-52 max-w-full cursor-pointer'} onClick={openPartyPicker}>+ Add Party</button>}
          </div>
        </section>
        {(party || isEdit) && <section className="border-b border-border md:border-r md:border-b-0">
          <header className={sectionHeader}>Ship To <button type="button" className={button + ' enabled:cursor-pointer'} disabled={!shipping?.addresses.length}
            aria-expanded={changingShipping} onClick={() => setChangingShipping(open => !open)}>Change Shipping Address</button></header>
          <div className="space-y-2 p-3">
            <h3 className="text-base font-semibold text-ink">{address?.name ?? party?.name ?? '—'}</h3>
            {party?.phone && <p className="text-sm"><span className="text-ink-muted">Phone Number </span>{party.phone}</p>}
            {address && <p className="whitespace-pre-line text-sm">{[address.address, address.city, address.pincode].filter(Boolean).join(', ')}</p>}
            {!address && initialOrder && party?.id === initialOrder.id && <p className="whitespace-pre-line text-sm"><span className="text-ink-muted">Address: </span>{formatShopperDeliveryAddress(initialOrder.recipient)}</p>}
            {changingShipping && <select className={field} aria-label="Shipping address" value={address?.id ?? ''} onChange={event => {
              setShippingChoice(event.target.value)
              setChangingShipping(false)
            }}>{shipping?.addresses.map(row => <option key={row.id} value={row.id}>{row.name} · {row.address}</option>)}</select>}
          </div>
        </section>}
        <section>
          <header className={sectionHeader}>
            <span>Invoice Details</span>
            <div className="flex items-center gap-2">
              {!creditNote && <label className="flex items-center gap-2 font-normal"><input type="checkbox" role="switch" disabled /> Repeat this Invoice</label>}
              <SettingsButton label="Invoice detail settings" onClick={() => setQuickSettingsSection('invoice')} />
            </div>
          </header>
          <div className="grid grid-cols-2 gap-3 p-3">
            <label className="grid gap-1 text-sm">{documentLabel} No.<input className={field} readOnly placeholder="—" value={invoiceNumber} /></label>
            <label className="grid gap-1 text-sm">{documentLabel} Date<input className={field} type="date" value={invoiceDate} onChange={event => setInvoiceDate(event.target.value)} /></label>
            {creditNote ? <label className="col-span-2 grid gap-1 text-sm">Link to Invoice
              <input className={field} readOnly value={posted?.number ?? sample?.number ?? ''} /></label> : paymentTerms === null
              ? <button type="button" className={add + ' col-span-2 min-h-10 cursor-pointer'} onClick={() => setPaymentTerms('30')}>+ Add Due Date</button>
              : <div className="relative col-span-2 grid grid-cols-2 gap-3 rounded border border-dashed border-border p-2">
                <button type="button" aria-label="Remove due date" className="absolute -top-2 -right-2 cursor-pointer rounded-full bg-white text-ink-muted" onClick={() => setPaymentTerms(null)}><CircleX size={17} /></button>
                <label className="grid min-w-0 gap-1 text-sm">Payment Terms
                  <span className="flex overflow-hidden rounded border border-border">
                    <input className="min-h-9 min-w-0 flex-1 px-3" inputMode="numeric" maxLength={4} value={paymentTerms} onChange={event => setPaymentTerms(event.target.value.replace(/\D/g, ''))} />
                    <span className="flex items-center bg-bg px-2">Days</span>
                  </span>
                </label>
                <label className="grid min-w-0 gap-1 text-sm">Due Date
                  <input className={field} type="date" min={invoiceDate} value={dueDate} onChange={event => {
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
        </section>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[920px] table-fixed border-collapse text-left text-sm">
          <thead className="bg-surface-sunken text-xs uppercase text-ink-muted">
            <tr>{columns.map(label => <th key={label} className={'border-r border-b border-border px-3 py-3 ' + (label === 'No' ? 'w-12' : label === 'Items' ? 'w-[22%]' : '')}>{label}</th>)}
              <th className="w-12 border-b border-border text-center"><SettingsButton label="Item column settings" onClick={() => setQuickSettingsSection('items')} /></th></tr>
          </thead>
          <tbody>{savedLines.map((line, index) => <tr key={line.id} className="border-b border-border text-sm [&>td]:border-r [&>td]:border-border [&>td]:p-2 [&>td]:align-top">
            <td className="text-center">{index + 1}</td>
            <td>{line.name}<textarea rows={2} className={field + ' mt-2 py-2'} aria-label={'Description for ' + line.name} placeholder="Enter Description (optional)"
              value={lineDetails[line.id]?.description ?? ''} onChange={event => {
                const description = event.target.value
                setLineDetails(details => ({ ...details, [line.id]: { ...details[line.id], description } }))
              }} /></td>
            <td><input className={field} aria-label={'HSN for ' + line.name} value={lineDetails[line.id]?.hsn ?? line.hsn ?? ''} onChange={event => {
              const hsn = event.target.value
              setLineDetails(details => ({ ...details, [line.id]: { ...details[line.id], hsn } }))
            }} /></td>
            <td /><td /><td />
            <td><LineValue label="Quantity" value={formatQty(line.quantity)} suffix={line.unit} /></td>
            <td><LineValue label="Price per item" prefix="₹" value={formatScaledInteger(line.price, 2)} /></td>
            <td><LineValue label="Discount amount" prefix="₹" value={formatScaledInteger(line.discount, 2)} /></td>
            <td><LineValue label="GST rate" value={line.rate ? `GST ${line.rate / 100}%` : 'None'} /></td>
            <td><LineValue label="Line amount" prefix="₹" value={formatScaledInteger(line.total, 2)} /></td>
            <td><button type="button" className="cursor-pointer text-danger" aria-label={'Remove ' + line.name} onClick={() => setRemoved(ids => [...ids, line.id])}><CircleX size={16} /></button></td>
          </tr>)}{lines.map(({ item, quantity }, index) => <tr key={item.id} className="border-b border-border text-sm [&>td]:border-r [&>td]:border-border [&>td]:p-2 [&>td]:align-top">
            <td className="text-center">{savedLines.length + index + 1}</td>
            <td><div className="mb-2">{item.name}</div>
              <textarea rows={2} className={field + ' py-2'} aria-label={'Description for ' + item.name} placeholder="Enter Description (optional)"
                value={lineDetails[item.id]?.description ?? ''} onChange={event => {
                  const description = event.target.value
                  setLineDetails(details => ({ ...details, [item.id]: { ...details[item.id], description } }))
                }} /></td>
            <td><input className={field} aria-label={'HSN for ' + item.name} value={lineDetails[item.id]?.hsn ?? item.hsn ?? ''} onChange={event => {
              const hsn = event.target.value
              setLineDetails(details => ({ ...details, [item.id]: { ...details[item.id], hsn } }))
            }} /></td>
            <td /><td /><td />
            <td><LineValue label="Quantity" value={formatQty(quantity)} suffix={item.unit} /></td>
            <td><LineValue label="Price per item" prefix="₹" value={formatScaledInteger(item.salePricePaise, 2)} /></td>
            <td><div className="grid gap-1"><LineValue label="Discount amount" prefix="₹" value="0" /><LineValue label="Discount percentage" value="0" suffix="%" /></div></td>
            <td><LineValue label="GST rate" value={item.gstRateBp ? `GST ${item.gstRateBp / 100}%` : 'None'} /></td>
            <td><LineValue label="Line amount" prefix="₹" value={formatScaledInteger(mulDiv(item.salePricePaise, quantity, QTY_SCALE), 2)} /></td>
            <td className="text-center"><button type="button" className="cursor-pointer text-danger" aria-label={'Remove ' + item.name} onClick={() => {
              setLines(rows => rows.filter(row => row.item.id !== item.id))
              setLineDetails(details => {
                const next = { ...details }
                delete next[item.id]
                return next
              })
            }}><CircleX size={16} /></button></td>
          </tr>)}{!creditNote && <tr><td colSpan={12} className="p-3">
            <div className="flex gap-3"><button type="button" className={add + ' min-h-10 flex-1 cursor-pointer'} onClick={() => { setScanMode(false); setItemPickerOpen(true) }}>+ Add Item</button>
              <button type="button" className={button + ' cursor-pointer'} onClick={() => { setScanMode(true); setItemPickerOpen(true) }}><ScanBarcode size={16} /> Scan Barcode</button></div>
          </td></tr>}</tbody>
          <tfoot className="border-y border-border bg-surface-sunken text-right">
            <tr><th colSpan={6} className="px-3 py-3">Subtotal</th><td className="px-3">{formatQty(lines.reduce((sum, line) => sum + line.quantity, savedLines.reduce((sum, line) => sum + line.quantity, 0)))}</td><td /><td className="px-3">{formatINR(savedLines.reduce((sum, line) => sum + line.discount, 0))}</td><td className="px-3">{formatINR(savedLines.reduce((sum, line) => sum + line.tax, 0))}</td><td colSpan={2} className="px-3">{formatINR(subtotal)}</td></tr>
          </tfoot>
        </table>
      </div>
      <InvoiceFooterFields scope={partyScope} loadBankAccounts={loadBankAccounts} posted={isEdit ? posted : undefined} previewQuote={initialOrder ? calculateStorefrontQuote(initialOrder.quote.lines.filter(line => !removed.includes(line.itemId)), { minimumOrderPaise: 0, deliveryChargePaise: initialOrder.quote.deliveryPaise, freeDeliveryEnabled: false, freeDeliveryMinimumPaise: 0 }) : undefined} creditTotals={creditNote ? {
        taxablePaise: savedLines.reduce((sum, line) => sum + line.total - line.tax, 0), totalPaise: subtotal,
      } : undefined} />
    </div>
    {preview && <div tabIndex={0} aria-label="Invoice preview" className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-surface-sunken">
      <article className="mx-auto min-w-[660px] max-w-4xl bg-white p-6 text-sm text-ink md:p-9">
        <p className="mb-4">{documentLabel.toUpperCase()} <span className="ml-2 rounded border border-border px-1 text-xs text-ink-muted">PREVIEW</span></p>
        <div className="grid grid-cols-2 border border-ink">
          <strong className="border-r border-ink p-4">{sample ? 'Sample Business' : businessName}</strong>
          <dl className="grid grid-cols-2 gap-2 p-4 text-center text-xs">
            <div><dt className="font-semibold">{documentLabel} No.</dt><dd>{invoiceNumber || '—'}</dd></div>
            <div><dt className="font-semibold">{documentLabel} Date</dt><dd>{invoiceDate ? new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' }).format(new Date(invoiceDate)) : '—'}</dd></div>
            {dueDate && <div className="col-span-2"><dt className="font-semibold">Due Date</dt><dd>{new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' }).format(new Date(dueDate))}</dd></div>}
          </dl>
          <div className="col-span-2 border-t border-ink p-3"><div className="text-xs">BILL TO</div><strong>{party?.name ?? '—'}</strong>
            {party?.id === posted?.partyId && posted?.partyAddressSnapshot && <p className="whitespace-pre-line">{posted.partyAddressSnapshot}</p>}
          </div>
        </div>
        <table className="w-full border-collapse text-left [&_td]:border [&_td]:border-ink [&_td]:p-2 [&_td]:align-top [&_th]:border [&_th]:border-ink [&_th]:p-2">
          <thead className="bg-amber-50"><tr>{['No.', 'Items', 'HSN', 'Quantity', 'Price/Item', 'Discount', 'Total', 'Batch No.', 'Exp. Date', 'Mfg Date'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{[...savedLines, ...lines.map(({ item, quantity }) => ({
            id: item.id, name: item.name, hsn: item.hsn, quantity, unit: item.unit, price: item.salePricePaise,
            discount: 0, total: mulDiv(item.salePricePaise, quantity, QTY_SCALE),
          }))].map((line, index) => <tr key={line.id}>
            <td>{index + 1}</td><td>{line.name}{lineDetails[line.id]?.description && <small className="block whitespace-pre-line">{lineDetails[line.id]?.description}</small>}</td>
            <td>{(lineDetails[line.id]?.hsn ?? line.hsn) || '—'}</td><td>{formatQty(line.quantity)} {line.unit}</td>
            <td>{formatINR(line.price)}</td><td>{formatINR(line.discount)}</td><td>{formatINR(line.total)}</td><td /><td /><td />
          </tr>)}
            <tr aria-hidden="true" className="h-64">{columns.slice(0, 10).map(column => <td key={column} />)}</tr>
          </tbody>
          <tfoot className="bg-amber-50"><tr><th colSpan={6}>Total</th><td>{formatINR(subtotal)}</td><td colSpan={3} /></tr></tfoot>
        </table>
        {posted && <table className="mt-3 w-full border-collapse text-center [&_td]:border [&_td]:border-ink [&_td]:p-2 [&_th]:border [&_th]:border-ink [&_th]:p-2">
          <thead className="bg-amber-50"><tr><th>HSN/SAC</th><th>Taxable Value</th><th>CGST</th><th>SGST</th><th>IGST</th><th>Cess</th><th>Total Tax Amount</th></tr></thead>
          <tbody>{posted.lines.filter(line => !removed.includes(line.id)).map(line => <tr key={line.id}>
            <td>{(lineDetails[line.id]?.hsn ?? line.hsnSnapshot) || '—'}</td><td>{formatINR(line.taxablePaise)}</td>
            <td>{formatINR(line.cgstPaise)}</td><td>{formatINR(line.sgstPaise)}</td><td>{formatINR(line.igstPaise)}</td><td>{formatINR(line.cessPaise)}</td>
            <td>{formatINR(line.cgstPaise + line.sgstPaise + line.igstPaise + line.cessPaise)}</td>
          </tr>)}</tbody>
        </table>}
      </article>
    </div>}
    {creatingParty && <CreatePartyDialog onSave={createParty} onClose={() => setCreatingParty(false)} />}
    {itemPickerOpen && <InvoiceItemPicker scanMode={scanMode} scope={partyScope} loadItems={loadItems} loadGodowns={loadGodowns} initial={lines} showPurchasePrice={showPurchasePrice} renderCreateItem={renderCreateItem}
      onClose={() => setItemPickerOpen(false)} onConfirm={selection => { setLines(selection); setItemPickerOpen(false) }} />}
    {quickSettingsSection && <InvoiceQuickSettings initialSection={quickSettingsSection} onClose={() => setQuickSettingsSection(null)} />}
    <KeyboardShortcuts enabled={!creatingParty && !itemPickerOpen && !quickSettingsSection} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen(open => !open)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}

function LineValue({ label, value, prefix, suffix }: { label: string; value: string; prefix?: string; suffix?: string }) {
  return <div className="flex min-h-9 min-w-0 items-stretch overflow-hidden rounded border border-border">
    {prefix && <span className="grid place-items-center bg-bg px-1.5">{prefix}</span>}
    <input aria-label={label} className="min-w-0 flex-1 px-1.5" readOnly value={value} />
    {suffix && <span className="grid place-items-center bg-bg px-1.5">{suffix}</span>}
  </div>
}
