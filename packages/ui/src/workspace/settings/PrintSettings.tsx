import { useId, useState } from 'react'
import { Minus, Plus, Printer } from 'lucide-react'
import {
  BARCODE_A4_LABEL_SIZES, BARCODE_LABEL_SIZES, BARCODE_PREVIEW_FIELDS, BARCODE_PREVIEW_FONT_MAX, BARCODE_PREVIEW_FONT_MIN,
  barcodePreviewPrinterSchema, barcodePreviewSizeSchema, barcodePreviewStyleSchema,
} from '@pos/contracts'
import { formatINR } from '@pos/domain'
import { UnsavedNavigation } from '../../components/UnsavedNavigation.tsx'
import { DescriptionSelect } from '../../components/DescriptionSelect.tsx'
import './print-settings.css'

type Field = typeof BARCODE_PREVIEW_FIELDS[number]['id']
type FieldStyle = ReturnType<typeof barcodePreviewStyleSchema.parse>
const initialFields: Record<Field, FieldStyle> = {
  businessName: { visible: true, bold: true, size: 22 },
  itemCode: { visible: true, bold: false, size: 22 },
  itemName: { visible: true, bold: false, size: 22 },
  mrp: { visible: true, bold: false, size: 22 },
  sellingPrice: { visible: true, bold: false, size: 22 },
}
const defaultPrinter = barcodePreviewPrinterSchema.parse('label')
const defaultSize = barcodePreviewSizeSchema.parse('50x25')
const defaultA4Size = BARCODE_A4_LABEL_SIZES[0]
const a4Options = BARCODE_A4_LABEL_SIZES.map(({ id, width, height, perSheet }) => ({
  id, label: `${width} × ${height} mm (${perSheet}/Sheet)`,
}))
const labelOptions = BARCODE_LABEL_SIZES.map(({ id, width, height, columns }) => ({
  id, label: `${width} × ${height} mm (${columns} ${columns === 1 ? 'Label' : 'Labels'}/Row)`,
}))

export function PrintSettingsView({ businessName }: { businessName: string }) {
  const [printer, setPrinter] = useState(defaultPrinter)
  const [size, setSize] = useState(defaultSize)
  const [a4Size, setA4Size] = useState<(typeof BARCODE_A4_LABEL_SIZES)[number]>(defaultA4Size)
  const [fields, setFields] = useState(initialFields)
  const printerName = useId()
  const label = BARCODE_LABEL_SIZES.find(option => option.id === size) ?? BARCODE_LABEL_SIZES[0]
  const a4 = printer === 'a4'
  const dimensions = a4 ? a4Size : label
  const dirty = printer !== defaultPrinter || size !== defaultSize || a4Size !== defaultA4Size || JSON.stringify(fields) !== JSON.stringify(initialFields)
  const reset = () => { setPrinter(defaultPrinter); setSize(defaultSize); setA4Size(defaultA4Size); setFields(initialFields) }
  const update = (field: Field, changes: Partial<FieldStyle>) => {
    setFields(current => {
      const result = barcodePreviewStyleSchema.safeParse({ ...current[field], ...changes })
      return result.success ? { ...current, [field]: result.data } : current
    })
  }
  const value = (field: Field, content: string) => fields[field].visible && <span
    style={{ fontSize: `clamp(9px, ${fields[field].size / 4}cqw, ${fields[field].size}px)`, fontWeight: fields[field].bold ? 700 : 400 }}>
    {content}
  </span>

  return <section className="barcode-settings" aria-labelledby="print-settings-title">
    <header className="barcode-settings-header">
      <h1 id="print-settings-title">Print Settings</h1>
      <button type="button" disabled aria-describedby="barcode-preview-status">Save Settings</button>
    </header>
    <div className="barcode-settings-layout">
      <section className="barcode-preview" aria-label="Barcode label preview">
        <div className="barcode-preview-frame">
          <div className="barcode-dimension-width">{dimensions.width} mm</div>
          <div className="barcode-label" style={{ aspectRatio: dimensions.width / dimensions.height }}>
            {value('businessName', businessName)}
            <svg viewBox="0 0 240 44" role="img" aria-label="Illustrative barcode pattern" className="barcode-bars">
              <defs><pattern id={printerName} width="48" height="44" patternUnits="userSpaceOnUse">
                <path d="M0 0h3v44H0zM6 0h2v44H6zM11 0h5v44h-5zM19 0h2v44h-2zM24 0h4v44h-4zM32 0h2v44h-2zM37 0h6v44h-6zM46 0h1v44h-1z" />
              </pattern></defs>
              <rect width="240" height="44" fill={`url(#${printerName})`} />
            </svg>
            {value('itemCode', '1234567890')}
            {value('itemName', 'Item 1')}
            <div className="barcode-label-prices">{value('mrp', `MRP: ${formatINR(10000)}`)}{value('sellingPrice', `SP: ${formatINR(10000)}`)}</div>
          </div>
          <div className="barcode-dimension-height">{dimensions.height} mm</div>
        </div>
        <p className="barcode-preview-caption">{a4 ? `${a4Size.perSheet} labels per sheet` : `${label.columns} ${label.columns === 1 ? 'label' : 'labels'} per row`}</p>
        <div className="barcode-preview-note"><Printer size={18} aria-hidden="true" /> Sample label for layout preview</div>
      </section>

      <div className="barcode-settings-options">
        <nav className="barcode-settings-tabs" aria-label="Print settings sections">
          <button type="button" disabled title="Thermal Settings will be available in a later update">Thermal Settings</button>
          <span aria-current="page">Barcode Print</span>
        </nav>
        <div className="barcode-controls">
          <section aria-labelledby="barcode-printer-heading">
            <h2 id="barcode-printer-heading">Print Settings</h2>
            <fieldset className="barcode-printer-type">
              <legend>Select Printer Type</legend>
              {barcodePreviewPrinterSchema.options.map(type => <label key={type}>
                {type === 'a4' ? 'A4' : 'Label'}
                <input type="radio" name={printerName} checked={printer === type} onChange={() => setPrinter(type)} />
              </label>)}
            </fieldset>
            <DescriptionSelect outlined label="Label Sizes" value={dimensions.id} options={a4 ? a4Options : labelOptions} onChange={id => {
              if (a4) {
                const option = BARCODE_A4_LABEL_SIZES.find(row => row.id === id)
                if (option) setA4Size(option)
              } else {
                const result = barcodePreviewSizeSchema.safeParse(id)
                if (result.success) setSize(result.data)
              }
            }} />
          </section>
          <section aria-labelledby="barcode-details-heading">
            <h2 id="barcode-details-heading">Show or hide details</h2>
            <h3>Fixed Columns</h3>
            <ul className="barcode-field-list">
              {BARCODE_PREVIEW_FIELDS.map(field => {
                const style = fields[field.id]
                return <li key={field.id}>
                  <label><input type="checkbox" checked={style.visible} onChange={event => update(field.id, { visible: event.target.checked })} />{field.label}</label>
                  <div className="barcode-field-actions">
                    <button type="button" title="Decrease font size" aria-label={`Decrease ${field.label} font size`} disabled={!style.visible || style.size <= BARCODE_PREVIEW_FONT_MIN}
                      onClick={() => update(field.id, { size: style.size - 1 })}><Minus size={13} aria-hidden="true" /></button>
                    <output aria-label={`${field.label} font size`}>{style.size}</output>
                    <button type="button" title="Increase font size" aria-label={`Increase ${field.label} font size`} disabled={!style.visible || style.size >= BARCODE_PREVIEW_FONT_MAX}
                      onClick={() => update(field.id, { size: style.size + 1 })}><Plus size={13} aria-hidden="true" /></button>
                    <button type="button" title="Toggle bold" aria-label={`Bold ${field.label}`} aria-pressed={style.bold} disabled={!style.visible} onClick={() => update(field.id, { bold: !style.bold })}>B</button>
                  </div>
                </li>
              })}
            </ul>
          </section>
          <p id="barcode-preview-status" className="barcode-controls-note">Preview only. Saving settings and printing are pending.</p>
        </div>
      </div>
    </div>
    <UnsavedNavigation dirty={dirty} onDiscard={reset} onSave={() => false} savingDisabled />
  </section>
}
