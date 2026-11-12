import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ChevronDown, CircleX, Eye, FilePenLine, Keyboard, ScanBarcode, Settings } from 'lucide-react'
import type { BankAccount } from '@pos/contracts'
import { Link } from 'react-router-dom'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import { SALES_INVOICES_PATH } from './routes.ts'
import CreatePartyDialog from '../parties/CreatePartyDialog.tsx'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { InvoiceFooterFields } from './InvoiceFooterFields.tsx'
import { InvoiceItemPicker, type InvoiceItemCatalog, type InvoiceItemSelection, type InvoiceGodown } from './InvoiceItemPicker.tsx'
import { formatINR, formatQty, formatScaledInteger, mulDiv, QTY_SCALE } from '@pos/domain'

const button = 'inline-flex min-h-9 items-center justify-center gap-2 rounded border border-border px-3 text-sm disabled:opacity-45'
const add = 'rounded border border-dashed border-current text-sm text-primary-deep'
const field = 'min-h-9 w-full rounded border border-border bg-white px-3 text-sm'
const sectionHeader = 'flex min-h-10 items-center justify-between border-b border-border px-3 text-xs font-semibold text-ink-muted'
const columns = ['No', 'Items', 'HSN', 'Batch No.', 'Exp. Date', 'Mfg Date', 'Qty', 'Price/Item (₹)', 'Discount', 'Tax', 'Amount (₹)']

function SettingsButton({ label }: { label: string }) {
  return <button className={button + ' px-2'} type="button" aria-label={label} disabled><Settings size={16} /></button>
}

type InvoiceParty = { id: string; name: string; phone: string | null }

export function CreateSalesInvoiceView({ partyScope, loadParties, loadBankAccounts, loadItems, loadGodowns, showPurchasePrice, renderCreateItem }: {
  partyScope: string
  loadParties: (search: string) => Promise<InvoiceParty[]>
  loadBankAccounts: () => Promise<BankAccount[]>
  loadItems: () => Promise<InvoiceItemCatalog>
  loadGodowns: (itemId: string) => Promise<InvoiceGodown[]>
  showPurchasePrice: boolean
  renderCreateItem?: ((onClose: () => void) => ReactNode) | undefined
}) {
  const { createParty, partyIntegration } = useWorkspaceUI()
  const [creatingParty, setCreatingParty] = useState(false)
  const [itemPickerOpen, setItemPickerOpen] = useState(false)
  const [scanMode, setScanMode] = useState(false)
  const [lines, setLines] = useState<InvoiceItemSelection[]>([])
  const [lineDetails, setLineDetails] = useState<Record<string, { description?: string; hsn?: string }>>({})
  const subtotal = lines.reduce((sum, line) => sum + mulDiv(line.item.salePricePaise, line.quantity, QTY_SCALE), 0)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [invoiceDate, setInvoiceDate] = useState(() => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  const [paymentTerms, setPaymentTerms] = useState<string | null>(null)
  const dueDate = invoiceDate && paymentTerms ? (() => {
    const date = new Date(invoiceDate)
    date.setUTCDate(date.getUTCDate() + Number(paymentTerms))
    return date.toISOString().slice(0, 10)
  })() : ''
  const [pickerOpen, setPickerOpen] = useState(false)
  const [party, setParty] = useState<InvoiceParty | null>(null)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250)
    return () => clearTimeout(timer)
  }, [search])
  const parties = useQuery({
    queryKey: ['invoice-party-picker', partyScope, query],
    enabled: pickerOpen,
    queryFn: () => loadParties(query),
  })
  return <section className="flex h-dvh flex-col gap-2 p-2 text-ink-body" aria-labelledby="create-sales-invoice-title">
    <header className="grid shrink-0 items-center gap-3 rounded-lg border border-border bg-white p-3 shadow-sm xl:grid-cols-[1fr_auto_1fr]">
      <div className="flex items-center gap-4">
        <Link className={button} to={SALES_INVOICES_PATH}><ArrowLeft size={16} /> Exit</Link>
        <h1 id="create-sales-invoice-title" className="text-lg font-semibold text-ink">Create Sales Invoice</h1>
      </div>
      <div className="flex w-fit rounded-lg bg-bg p-0.5 text-sm">
        <span className="inline-flex items-center gap-2 rounded-md bg-white px-3 py-2 font-medium text-primary-deep"><FilePenLine size={16} /> Edit Mode</span>
        <button type="button" disabled className="inline-flex items-center gap-2 px-3 py-2 text-ink-muted opacity-60"><Eye size={16} /> Preview Mode</button>
      </div>
      <div className="flex flex-wrap items-center gap-2 xl:justify-end">
        <SettingsButton label="Invoice settings" />
        <button type="button" disabled className={button + ' bg-bg'}>Save &amp; New</button>
        <button type="button" disabled className={button + ' border-primary bg-primary text-white'}>Save</button>
        <button type="button" className={button} aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(true)}><Keyboard size={17} /></button>
      </div>
    </header>
    <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-white shadow-sm">
      <div className="grid border-b border-border md:grid-cols-[3fr_2fr]">
        <section className="border-b border-border md:border-r md:border-b-0">
          <header className={sectionHeader}>Bill To <SettingsButton label="Billing settings" /></header>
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
                      onClick={() => { setParty(row); setPickerOpen(false) }}>
                      <span>{row.name}{row.phone && <small className="ml-2 text-ink-muted">{row.phone}</small>}</span><span aria-label="Balance unavailable">—</span>
                    </button>)}
                </div>
                {partyIntegration?.canWrite && <div className="p-2">
                  <button type="button" title="Shift + Y" className={add + ' grid min-h-9 w-full cursor-pointer place-items-center'}
                    onClick={() => { setPickerOpen(false); setCreatingParty(true) }}>+ Create Party</button>
                </div>}
              </div>
            </> : <button type="button" className={add + ' h-36 w-52 max-w-full cursor-pointer'} onClick={() => { setSearch(''); setPickerOpen(true) }}>
              {party ? <><span className="block font-semibold">{party.name}</span>{party.phone}</> : '+ Add Party'}
            </button>}
          </div>
        </section>
        <section>
          <header className={sectionHeader}>
            <span>Invoice Details</span>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 font-normal"><input type="checkbox" role="switch" disabled /> Repeat this Invoice</label>
              <SettingsButton label="Invoice detail settings" />
            </div>
          </header>
          <div className="grid grid-cols-2 gap-3 p-3">
            <label className="grid gap-1 text-sm">Sales Invoice No.<input className={field} readOnly placeholder="—" /></label>
            <label className="grid gap-1 text-sm">Sales Invoice Date<input className={field} type="date" value={invoiceDate} onChange={event => setInvoiceDate(event.target.value)} /></label>
            {paymentTerms === null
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
              <th className="w-12 border-b border-border text-center"><SettingsButton label="Item column settings" /></th></tr>
          </thead>
          <tbody>{lines.map(({ item, quantity }, index) => <tr key={item.id} className="border-b border-border text-sm [&>td]:border-r [&>td]:border-border [&>td]:p-2 [&>td]:align-top">
            <td className="text-center">{index + 1}</td>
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
          </tr>)}<tr><td colSpan={12} className="p-3">
            <div className="flex gap-3"><button type="button" className={add + ' min-h-10 flex-1 cursor-pointer'} onClick={() => { setScanMode(false); setItemPickerOpen(true) }}>+ Add Item</button>
              <button type="button" className={button + ' cursor-pointer'} onClick={() => { setScanMode(true); setItemPickerOpen(true) }}><ScanBarcode size={16} /> Scan Barcode</button></div>
          </td></tr></tbody>
          <tfoot className="border-y border-border bg-surface-sunken text-right">
            <tr><th colSpan={6} className="px-3 py-3">Subtotal</th><td className="px-3">{formatQty(lines.reduce((sum, line) => sum + line.quantity, 0))}</td><td /><td className="px-3">₹0</td><td className="px-3">₹0</td><td colSpan={2} className="px-3">{formatINR(subtotal)}</td></tr>
          </tfoot>
        </table>
      </div>
      <InvoiceFooterFields scope={partyScope} loadBankAccounts={loadBankAccounts} />
    </div>
    {creatingParty && <CreatePartyDialog onSave={createParty} onClose={() => setCreatingParty(false)} />}
    {itemPickerOpen && <InvoiceItemPicker scanMode={scanMode} scope={partyScope} loadItems={loadItems} loadGodowns={loadGodowns} initial={lines} showPurchasePrice={showPurchasePrice} renderCreateItem={renderCreateItem}
      onClose={() => setItemPickerOpen(false)} onConfirm={selection => { setLines(selection); setItemPickerOpen(false) }} />}
    <KeyboardShortcuts enabled={!creatingParty && !itemPickerOpen} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={() => setShortcutsOpen(open => !open)} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}

function LineValue({ label, value, prefix, suffix }: { label: string; value: string; prefix?: string; suffix?: string }) {
  return <div className="flex min-h-9 min-w-0 items-stretch overflow-hidden rounded border border-border">
    {prefix && <span className="grid place-items-center bg-bg px-1.5">{prefix}</span>}
    <input aria-label={label} className="min-w-0 flex-1 px-1.5" readOnly value={value} />
    {suffix && <span className="grid place-items-center bg-bg px-1.5">{suffix}</span>}
  </div>
}
