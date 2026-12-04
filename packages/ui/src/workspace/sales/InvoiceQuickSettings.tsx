import { Button, IconButton } from "../../components/Button.tsx";
import { useState } from 'react'
import { FileText, PanelsTopLeft, Trash2, Users } from 'lucide-react'
import { INDUSTRY_TYPES } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import '../parties/party-dialog.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

const sections = [
  { id: 'invoice', label: 'Invoice Details', icon: FileText },
  { id: 'party', label: 'Party Details', icon: Users },
  { id: 'items', label: 'Item Table Details', icon: PanelsTopLeft },
] as const
const suggestions = ['Challan No.', 'Dispatched Through', 'Email ID', 'Financed By', 'Salesman', 'Transport Name', 'Warranty Period', 'PO Number', 'E-way Bill Number', 'Vehicle Number']
const fixedColumns = ['Quantity', 'Price/Item (₹)']
const trackingColumns = ['Batch No.', 'Exp. Date', 'Mfg Date']
const itemOptions = [
  ['Show Purchase Price while adding Items', 'Add purchase price while adding items', true],
  ['Show Item Image on Invoice', 'Applies to all vouchers except Payment In and Payment Out', false],
  ['Price History', 'Show the last five sales or purchase prices for each party and item', false],
] as const
const button = workspaceButton + ' font-semibold'
const field = workspaceField

export type InvoiceQuickSettingsSection = (typeof sections)[number]['id']

export function InvoiceQuickSettings({ initialSection, onClose }: { initialSection: InvoiceQuickSettingsSection; onClose: () => void }) {
  const { partySettings } = useWorkspaceUI()
  const [section, setSection] = useState(initialSection)
  const [numbering, setNumbering] = useState(false)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const [industry, setIndustry] = useState('electronics')
  const [prefix, setPrefix] = useState('')
  const [sequence, setSequence] = useState('')
  const [custom, setCustom] = useState(() => ({
    invoice: [] as { id: string; name: string }[],
    party: partySettings.customFields.map(row => ({ ...row })),
    items: [] as { id: string; name: string }[],
  }))
  const checkbox = (id: string, label: string, visible = false) => <label key={id} className="flex cursor-pointer items-center gap-2 rounded border border-border px-3 py-2.5">
    <FormInput className="accent-primary" type="checkbox" checked={checked[id] ?? visible}
      onChange={event => { const value = event.target.checked; setChecked(current => ({ ...current, [id]: value })) }} />{label}
  </label>

  return <Modal title="Quick Settings" onClose={onClose} className="party-create-dialog party-settings-dialog">
    <div className="grid min-h-0 flex-1 gap-3 overflow-auto p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
      <nav aria-label="Quick Settings sections" className="flex flex-wrap content-start gap-2 rounded-lg border border-border p-3 sm:flex-col">
        {sections.map(({ id, label, icon: Icon }) => <Button key={id} type="button" aria-pressed={section === id}
          className={'flex cursor-pointer items-center gap-2 rounded-md px-3 py-2 text-left ' + (section === id ? 'bg-primary/10 font-semibold text-primary-deep' : 'text-ink-muted hover:bg-bg')}
          onClick={() => setSection(id)}><Icon size={17} />{label}</Button>)}
      </nav>
      <div className="grid content-start gap-3 sm:min-h-0 sm:overflow-auto">
        {section === 'invoice' && <div className="rounded-lg border border-border p-3">
          <label className="flex items-center justify-between gap-3">
            <span><strong className="block">Invoice Prefix &amp; Sequence Number</strong><small className="text-ink-muted">Add a custom prefix and sequence for the invoice number</small></span>
            <FormInput className="cursor-pointer accent-primary" type="checkbox" role="switch" checked={numbering} onChange={event => setNumbering(event.target.checked)} />
          </label>
          {numbering && <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1">Prefix<FormInput className={field} value={prefix} onChange={event => setPrefix(event.target.value)} /></label>
            <label className="grid gap-1">Sequence Number<FormInput className={field} inputMode="numeric" value={sequence} onChange={event => setSequence(event.target.value.replace(/\D/g, ''))} /></label>
          </div>}
        </div>}
        {section === 'items' && itemOptions.map(([label, description, enabled]) => <label key={label} className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border p-3">
          <span><strong className="block">{label}</strong><small className="text-ink-muted">{description}</small></span>
          <FormInput className="accent-primary" type="checkbox" role="switch" checked={checked[label] ?? enabled}
            onChange={event => { const value = event.target.checked; setChecked(current => ({ ...current, [label]: value })) }} />
        </label>)}
        <section className="grid gap-2 rounded-lg border border-border p-3">
          <h3 className="text-base font-semibold">{section === 'invoice' ? 'Show or Hide Invoice Custom Fields' : section === 'party' ? 'Add party custom fields' : 'Show or Hide Item Table Columns'}</h3>
          {section === 'invoice' && <>
            <label className="my-2 flex items-center justify-between gap-2">Industry Type
              <FormSelect className={field} value={industry} onChange={event => setIndustry(event.target.value)}><option value="">Select Industry</option>{INDUSTRY_TYPES.map(industry => <option key={industry.id} value={industry.id}>{industry.label}</option>)}</FormSelect>
            </label>
            <p className="text-xs text-ink-muted">Suggested Custom Fields</p>
            {suggestions.map(label => checkbox('suggested-' + label, label))}
          </>}
          {section === 'items' && <><p className="mt-2 text-xs text-ink-muted">Fixed Columns</p>{fixedColumns.map(label => checkbox(label, label, true))}</>}
          <p className="mt-2 text-xs text-ink-muted">Your Custom Fields</p>
          {custom[section].map(({ id, name }, index) => <div key={id} className="flex gap-2">
            {section === 'items' && <FormInput type="checkbox" className="accent-primary" aria-label={'Show custom field ' + (index + 1)}
              checked={checked[id] ?? false} onChange={event => { const value = event.target.checked; setChecked(current => ({ ...current, [id]: value })) }} />}
            <FormInput className={field + ' min-w-0 flex-1'} aria-label={'Custom field ' + (index + 1)} placeholder="Enter field name" value={name}
              onChange={event => { const value = event.target.value; setCustom(current => ({ ...current, [section]: current[section].map(row => row.id === id ? { ...row, name: value } : row) })) }} />
            <IconButton type="button" className={button + ' cursor-pointer text-danger'} aria-label={'Remove custom field ' + (index + 1)}
              onClick={() => setCustom(current => ({ ...current, [section]: current[section].filter(row => row.id !== id) }))}><Trash2 size={16} /></IconButton>
          </div>)}
          {section === 'items' && trackingColumns.map(label => checkbox(label, label, true))}
          <Button type="button" className="mt-2 min-h-9 cursor-pointer rounded border border-dashed border-primary text-primary-deep"
            onClick={() => { const id = crypto.randomUUID(); setCustom(current => ({ ...current, [section]: [...current[section], { id, name: '' }] })) }}>+ Add New Field</Button>
        </section>
      </div>
    </div>
    <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border p-3">
      <span className="mr-auto text-xs text-ink-muted">Settings preview</span>
      <Button className={button + ' cursor-pointer'} type="button" onClick={onClose}>Cancel</Button>
      <Button className={button + ' bg-primary text-white opacity-45'} type="button" disabled>Save</Button>
    </footer>
  </Modal>
}
