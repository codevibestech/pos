import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceTabGroup, WorkspaceTabPanel } from "../../components/WorkspaceTabs.tsx";
import { useId, useState } from 'react'
import { Minus, Plus, Printer } from 'lucide-react'
import {
  BARCODE_A4_LABEL_SIZES, BARCODE_LABEL_SIZES, BARCODE_PREVIEW_FIELDS, BARCODE_PREVIEW_FONT_MAX, BARCODE_PREVIEW_FONT_MIN,
  barcodePreviewPrinterSchema, barcodePreviewSizeSchema, barcodePreviewStyleSchema,
  BARCODE_FIELD_LIMIT, barcodeA4SizeSchema, barcodePrintLayout, barcodePrintSettingsSchema, type BarcodePrintSettings,
} from '@pos/contracts'
import { BarcodeLabel } from '../../components/BarcodeLabel.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { toast } from '../../store/toastStore.ts'
import { LeavePageConfirmation } from '../../components/LeavePageConfirmation.tsx'
import { DescriptionSelect } from '../../components/DescriptionSelect.tsx'
import { ContentSkeleton } from '../../components/AsyncState.tsx'
import './print-settings.css'
import { FormInput } from '../../components/FormControls.tsx'

type Field = typeof BARCODE_PREVIEW_FIELDS[number]['id']
type FieldStyle = ReturnType<typeof barcodePreviewStyleSchema.parse>
const defaultCustomStyle: FieldStyle = { visible: false, size: 22, bold: false }
const printTabs = [
  { id: "thermal", label: "Thermal Settings", disabled: true, title: "Thermal Settings will be available in a later update" },
  { id: "barcode", label: "Barcode Print" },
] as const
const a4Options = BARCODE_A4_LABEL_SIZES.map(({ id, width, height }) => {
  const { columns, rows } = barcodePrintLayout({ printer: 'a4', size: '50x25', a4Size: id })
  return { id, label: `${width} × ${height} mm (${columns * rows}/Sheet)` }
})
const labelOptions = BARCODE_LABEL_SIZES.map(({ id, width, height, columns }) => ({
  id, label: `${width} × ${height} mm (${columns} ${columns === 1 ? 'Label' : 'Labels'}/Row)`,
}))

export function PrintSettingsView({ businessName, initial, customFields, customFieldsPending, customFieldsStatus, onSave }: {
  businessName: string
  initial: BarcodePrintSettings
  customFields: readonly { id: string; name: string }[]
  customFieldsPending?: boolean
  customFieldsStatus?: string | undefined
  onSave: (settings: BarcodePrintSettings) => void
}) {
  const tabsId = useId()
  const [saved, setSaved] = useState(initial)
  const [draft, setDraft] = useState(initial)
  const action = useUIAction()
  const printerName = useId()
  const { label, columns, rows } = barcodePrintLayout(draft)
  const a4 = draft.printer === 'a4'
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const visibleCount = [...Object.values(draft.fields), ...Object.values(draft.customFields)].filter(field => field.visible).length
  const update = (group: 'fields' | 'customFields', id: string, style: FieldStyle, changes: Partial<FieldStyle>) => {
    const result = barcodePreviewStyleSchema.safeParse({ ...style, ...changes })
    if (result.success) setDraft(current => ({ ...current, [group]: { ...current[group], [id]: result.data } }))
  }
  const save = () => {
    if (!dirty) return
    void action.run(() => {
      const settings = barcodePrintSettingsSchema.parse(draft)
      onSave(settings)
      setSaved(draft)
      toast.success('Barcode print settings saved')
    }, draft)
  }
  const renderField = (group: 'fields' | 'customFields', id: Field | string, name: string, style: FieldStyle) =>
    <li key={id}>
      <label><FormInput type="checkbox" checked={style.visible} disabled={action.pending || (!style.visible && visibleCount >= BARCODE_FIELD_LIMIT)}
        onChange={event => update(group, id, style, { visible: event.target.checked })} />{name}</label>
      <div className="barcode-field-actions">
        <IconButton type="button" title="Decrease font size" aria-label={`Decrease ${name} font size`}
          disabled={action.pending || !style.visible || style.size <= BARCODE_PREVIEW_FONT_MIN}
          onClick={() => update(group, id, style, { size: style.size - 1 })}><Minus size={13} aria-hidden="true" /></IconButton>
        <output aria-label={`${name} font size`}>{style.size}</output>
        <IconButton type="button" title="Increase font size" aria-label={`Increase ${name} font size`}
          disabled={action.pending || !style.visible || style.size >= BARCODE_PREVIEW_FONT_MAX}
          onClick={() => update(group, id, style, { size: style.size + 1 })}><Plus size={13} aria-hidden="true" /></IconButton>
        <Button type="button" title="Toggle bold" aria-label={`Bold ${name}`} aria-pressed={style.bold}
          disabled={action.pending || !style.visible} onClick={() => update(group, id, style, { bold: !style.bold })}>B</Button>
      </div>
    </li>

  return <section className="barcode-settings" aria-labelledby="print-settings-title">
    <WorkspaceHeader
      className="barcode-settings-header"
      titleId="print-settings-title"
      title="Print Settings"
      actions={<Button type="button" disabled={!dirty || action.pending} onClick={save} aria-describedby="barcode-preview-status">Save Settings</Button>}
    />
    <div className="barcode-settings-layout">
      <section className="barcode-preview" aria-label="Barcode label preview">
        <div className="barcode-preview-frame">
          <div className="barcode-dimension-width">{label.width} mm</div>
          <div className="barcode-label" style={{ aspectRatio: label.width / label.height }}>
            <BarcodeLabel businessName={businessName} name="Item 1" code="1234567890" sale={10000}
              settings={draft} customFields={customFields.map(field => ({ id: field.id, value: field.name }))} />
          </div>
          <div className="barcode-dimension-height">{label.height} mm</div>
        </div>
        <p className="barcode-preview-caption">{a4 ? `${columns * rows} labels per sheet` : `${columns} ${columns === 1 ? 'label' : 'labels'} per row`}</p>
        <div className="barcode-preview-note"><Printer size={18} aria-hidden="true" /> Sample label for layout preview</div>
      </section>

      <div className="barcode-settings-options">
        <WorkspaceTabGroup id={tabsId} className="barcode-settings-tabs" label="Print settings sections" options={printTabs} value="barcode" />
        <WorkspaceTabPanel groupId={tabsId} tab="barcode" className="barcode-controls">
          <section aria-labelledby="barcode-printer-heading">
            <h2 id="barcode-printer-heading">Print Settings</h2>
            <fieldset className="barcode-printer-type">
              <legend>Select Printer Type</legend>
              {barcodePreviewPrinterSchema.options.map(type => <label key={type}>
                {type === 'a4' ? 'A4' : 'Label'}
                <FormInput type="radio" name={printerName} checked={draft.printer === type} onChange={() => setDraft({ ...draft, printer: type })} />
              </label>)}
            </fieldset>
            <DescriptionSelect outlined label="Label Sizes" value={label.id} options={a4 ? a4Options : labelOptions} onChange={id => {
              if (a4) {
                const result = barcodeA4SizeSchema.safeParse(id)
                if (result.success) setDraft({ ...draft, a4Size: result.data })
              } else {
                const result = barcodePreviewSizeSchema.safeParse(id)
                if (result.success) setDraft({ ...draft, size: result.data })
              }
            }} />
          </section>
          <section aria-labelledby="barcode-details-heading">
            <h2 id="barcode-details-heading">Show or hide details</h2>
            <h3>Fixed Columns</h3>
            <ul className="barcode-field-list">
              {BARCODE_PREVIEW_FIELDS.map(field => renderField('fields', field.id, field.label, draft.fields[field.id]))}
            </ul>
            <h3>Custom Fields</h3>
            <p>Select up to {BARCODE_FIELD_LIMIT} fields per label.</p>
            {customFieldsPending && <ContentSkeleton label="Loading custom item fields" cards={1} />}
            {customFieldsStatus && <p role="status">{customFieldsStatus}</p>}
            {customFields.length > 0 && <ul className="barcode-field-list">
              {customFields.map(field => renderField('customFields', field.id, field.name, draft.customFields[field.id] ?? defaultCustomStyle))}
            </ul>}
            {!customFieldsPending && !customFieldsStatus && Object.keys(draft.customFields).some(id => !customFields.some(field => field.id === id)) &&
              <Button type="button" onClick={() => setDraft({
                ...draft,
                customFields: Object.fromEntries(Object.entries(draft.customFields).filter(([id]) => customFields.some(field => field.id === id))),
              })}>Remove unavailable fields</Button>}
          </section>
          <p id="barcode-preview-status" className="barcode-controls-note">Settings are saved for this business in this browser.</p>
        </WorkspaceTabPanel>
      </div>
    </div>
    <LeavePageConfirmation active={dirty} title="Discard unsaved barcode settings?" description="Leaving will discard changes made since your last save." />
  </section>
}
