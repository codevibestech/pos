import { IconButton, Button } from "../../../components/Button.tsx";
import { ArrowDown, ArrowUp, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { InvoiceSettingField, InvoiceDesignerSettings, InvoiceSettingsSection } from '@pos/contracts'
import { useState } from 'react'
import { uuidv7 } from 'uuidv7'
import { ConfirmationDialog } from '../../../components/ConfirmationDialog.tsx'
import { FormInput, FormSelect } from '../../../components/FormControls.tsx'

export function FieldControls({ draft, section, change, errors, basic = false, visibleIds }: {
  draft: InvoiceDesignerSettings; section: InvoiceSettingsSection; change: (value: InvoiceDesignerSettings) => void; errors: Record<string, string>; basic?: boolean; visibleIds?: readonly string[]
}) {
  const [expanded, setExpanded] = useState<string | null>(null)
  const [removing, setRemoving] = useState<InvoiceSettingField | null>(null)
  const update = (id: string, patch: Partial<InvoiceSettingField>) => change({ ...draft, fields: draft.fields.map((f) => f.id === id ? { ...f, ...patch } : f) })
  const fields = draft.fields.filter((f) => f.section === section && (!visibleIds || visibleIds.includes(f.id) || f.custom))
  const move = (field: InvoiceSettingField, offset: number) => {
    const target = fields[fields.indexOf(field) + offset]
    if (!target) return
    const next = [...draft.fields]
    const a = next.indexOf(field); const b = next.indexOf(target)
    next[a] = target; next[b] = field
    change({ ...draft, fields: next })
  }
  return <div className="invoice-field-list">
    {!basic && <><div className="invoice-panel-title"><h3>Fields & order</h3><span>{fields.filter((f) => f.visible).length} visible</span></div>
    <p className="invoice-help">Rename, reorder or style a field. Hiding it preserves its value.</p></>}
    {fields.map((field, index) => {
      const path = `fields.${draft.fields.indexOf(field)}.label`
      const error = errors[path]
      return <div className="invoice-field" key={field.id}>
        <div className="invoice-field-row">
          <FormInput type="checkbox" aria-label={`Show ${field.label}`} checked={field.visible} disabled={field.id === 'items.name'} onChange={(e) => update(field.id, { visible: e.target.checked })} />
          {basic && !field.custom ? <span>{field.id === 'miscellaneous.receiver' ? "Enable receiver's signature field on invoice" : field.label}</span> : <FormInput aria-label={`Label for ${field.id}`} name={path} maxLength={50} value={field.label} aria-invalid={Boolean(error)} aria-describedby={error ? `error-${field.id}` : undefined} onChange={(e) => update(field.id, { label: e.target.value })} />}
          {!basic && <>
          <IconButton type="button" aria-label={`Move ${field.label} up`} disabled={index === 0} onClick={() => move(field, -1)}><ArrowUp size={14} /></IconButton>
          <IconButton type="button" aria-label={`Move ${field.label} down`} disabled={index === fields.length - 1} onClick={() => move(field, 1)}><ArrowDown size={14} /></IconButton>
          <IconButton type="button" aria-label={`Style ${field.label}`} aria-expanded={expanded === field.id} onClick={() => setExpanded(expanded === field.id ? null : field.id)}><SlidersHorizontal size={15} /></IconButton>
          </>}
          {field.custom && <IconButton type="button" aria-label={`Remove ${field.label}`} onClick={() => setRemoving(field)}><Trash2 size={14} /></IconButton>}
        </div>
        {error && <p className="invoice-error" id={`error-${field.id}`}>{error}</p>}
        {(expanded === field.id || Object.keys(errors).some((key) => key.startsWith(`fields.${draft.fields.indexOf(field)}.style.`))) && <div className="invoice-field-style">
          {section === 'items' && <label>Column width weight (1–4)<FormInput type="range" min={1} max={4} value={field.width} onChange={(e) => update(field.id, { width: e.target.valueAsNumber })} /></label>}
          <label className="invoice-check"><FormInput type="checkbox" checked={field.style !== null} onChange={(e) => update(field.id, { style: e.target.checked ? { size: draft.textSize, color: draft.color, bold: false, align: 'left' } : null })} />Override global style</label>
          {field.style && <div className="invoice-control-grid">
            <label><span className="outlined-field-caption">Size (pt)</span><FormInput type="number" aria-invalid={Boolean(errors[`fields.${draft.fields.indexOf(field)}.style.size`])} name={`fields.${draft.fields.indexOf(field)}.style.size`} min={8} max={18} value={Number.isFinite(field.style.size) ? field.style.size : ''} onChange={(e) => update(field.id, { style: { ...field.style!, size: e.target.valueAsNumber } })} /></label>
            <label><span className="outlined-field-caption">Alignment</span><FormSelect value={field.style.align} onChange={(e) => update(field.id, { style: { ...field.style!, align: e.target.value as 'left' | 'center' | 'right' } })}><option>left</option><option>center</option><option>right</option></FormSelect></label>
            <label>Color<FormInput type="color" value={field.style.color} onChange={(e) => update(field.id, { style: { ...field.style!, color: e.target.value } })} /></label>
            <label className="invoice-check"><FormInput type="checkbox" checked={field.style.bold} onChange={(e) => update(field.id, { style: { ...field.style!, bold: e.target.checked } })} />Bold</label>
          </div>}
        </div>}
      </div>
    })}
    {['invoice', 'party', 'items'].includes(section) && <Button type="button" className="invoice-add" disabled={fields.filter((f) => f.custom).length >= 10} onClick={() => {
      const count = fields.filter((f) => f.custom).length
      let number = count + 1
      while (fields.some((f) => f.label.toLowerCase() === `custom field ${number}`)) number++
      change({ ...draft, fields: [...draft.fields, { id: uuidv7(), section, label: `Custom field ${number}`, custom: true, kind: 'text', visible: true, style: null, width: 1 }] })
    }}>+ Add custom {section === 'items' ? 'column' : 'field'}</Button>}
    {fields.filter((f) => f.custom).map((field) => <label key={field.id} className="invoice-custom-kind"><span className="outlined-field-caption">{field.label} value type</span><FormSelect aria-label={`Value type for ${field.label}`} value={field.kind} onChange={(e) => update(field.id, { kind: e.target.value as InvoiceSettingField['kind'] })}><option value="text">Text</option><option value="number">Number</option><option value="date">Date</option></FormSelect></label>)}
    {removing && <ConfirmationDialog title="Remove custom field?" description={`Remove “${removing.label}” from this draft? Master records are unchanged. You can undo this edit.`} confirmLabel="Remove field" onClose={() => setRemoving(null)} onConfirm={() => { change({ ...draft, fields: draft.fields.filter((f) => f.id !== removing.id) }); setRemoving(null) }} />}
  </div>
}
