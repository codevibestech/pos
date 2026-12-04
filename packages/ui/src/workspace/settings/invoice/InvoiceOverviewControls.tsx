import { Button } from "../../../components/Button.tsx";
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, LayoutTemplate } from 'lucide-react'
import type { InvoiceDesignerSettings, InvoiceSettingsSection } from '@pos/contracts'
import { InvoiceColorControls } from './InvoiceColorControls.tsx'
import { FieldControls } from './FieldControls.tsx'
import { SectionControls } from './SectionControls.tsx'
import { FormInput } from '../../../components/FormControls.tsx'

const quickFields = [
  ['party.balance', 'Show party balance in invoice'], ['items.free', 'Enable free item quantity'],
  ['items.alternate', 'Show alternate unit in invoice'], ['business.phone', 'Show phone number on invoice'], ['invoice.time', 'Show time on invoices'],
] as const
const groups = [
  { section: 'invoice', label: 'Invoice Details', ids: ['invoice.po', 'invoice.eway', 'invoice.vehicle'] },
  { section: 'party', label: 'Party Details', ids: [] },
  { section: 'items', label: 'Item Table Columns', ids: ['items.rate', 'items.qty', 'items.batch', 'items.expiry', 'items.manufactured'] },
  { section: 'miscellaneous', label: 'Miscellaneous Details', ids: ['miscellaneous.receiver'] },
] as const

export function InvoiceOverviewControls({ draft, change, errors, industry, selectSection }: {
  draft: InvoiceDesignerSettings; change: (value: InvoiceDesignerSettings) => void; errors: Record<string, string>; industry: string; selectSection: (section: InvoiceSettingsSection) => void
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const errorSections = Object.keys(errors).map((path) => path.startsWith('fields.') ? draft.fields[Number(path.split('.')[1])]?.section : path === 'terms' ? 'miscellaneous' : undefined).filter(Boolean).join(',')
  useEffect(() => {
    const sections = errorSections.split(',').filter(Boolean)
    if (sections.length) setOpen((current) => new Set([...current, ...sections]))
  }, [errorSections])
  const setVisibility = (id: string, visible: boolean) => change({ ...draft, fields: draft.fields.map((field) => field.id === id ? { ...field, visible } : field) })
  return <>
    <section className="invoice-overview-theme"><div className="invoice-active-template"><LayoutTemplate size={32} /><div><strong>Your invoice template</strong><p>One active template for this business</p></div></div><Link className="invoice-customize-link" to="/app/settings/invoice/customise">Create your own theme</Link></section>
    <section className="invoice-overview-block"><InvoiceColorControls value={draft.color} onChange={(color) => change({ ...draft, color })} /></section>
    <section className="invoice-overview-block"><h2>Theme Settings</h2>
      {quickFields.slice(0, 2).map(([id, label]) => <label className="invoice-check" key={id}><FormInput type="checkbox" checked={draft.fields.find((field) => field.id === id)?.visible ?? false} onChange={(e) => setVisibility(id, e.target.checked)} />{label}</label>)}
      <label className="invoice-check"><FormInput type="checkbox" checked={draft.description} onChange={(e) => change({ ...draft, description: e.target.checked })} />Show item description in invoice</label>
      {quickFields.slice(2).map(([id, label]) => <label className="invoice-check" key={id}><FormInput type="checkbox" checked={draft.fields.find((field) => field.id === id)?.visible ?? false} onChange={(e) => setVisibility(id, e.target.checked)} />{label}</label>)}
      <label className="invoice-check"><FormInput type="checkbox" checked={draft.priceHistory} onChange={(e) => change({ ...draft, priceHistory: e.target.checked })} />Price History</label><p className="invoice-help">Last five sales/purchase prices for the selected party and item, while making an invoice.</p>
    </section>
    {groups.map((group) => <section className="invoice-overview-group" key={group.section}><Button type="button" className="invoice-overview-summary" aria-expanded={open.has(group.section)} aria-controls={`invoice-overview-${group.section}`} onClick={() => { setOpen((current) => { const next = new Set(current); if (next.has(group.section)) next.delete(group.section); else next.add(group.section); return next }); selectSection(group.section) }}>{group.label}<ChevronDown size={18} /></Button>
      {open.has(group.section) && <div className="invoice-overview-group-body" id={`invoice-overview-${group.section}`}>
        {group.section === 'invoice' && <label><span className="outlined-field-caption">Industry type</span><FormInput value={industry || 'Set in Business Settings'} readOnly /></label>}
        {group.section === 'miscellaneous' && <SectionControls draft={draft} section="miscellaneous" change={change} errors={errors} industry={industry} showFields={false} />}
        <FieldControls draft={draft} section={group.section} change={change} errors={errors} basic visibleIds={group.ids} />
      </div>}
    </section>)}
  </>
}
