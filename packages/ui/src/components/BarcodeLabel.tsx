import { barcodePrintLayout, defaultBarcodePrintSettings, type BarcodePrintSettings } from '@pos/contracts'
import { formatINR } from '@pos/domain'
import { barcodeModules, barcodePattern, BarcodeGraphic } from './BarcodeGraphic.tsx'

const defaultSettings = defaultBarcodePrintSettings()

export function barcodeFitsLabel(pattern: string, width: number) {
  return Boolean(pattern) && barcodeModules(pattern) * 0.19 <= width - 2
}

export function BarcodeLabel({ businessName, name, code, sale, settings = defaultSettings, customFields = [] }: {
  businessName: string
  name: string
  code: string
  sale: number
  settings?: BarcodePrintSettings | undefined
  customFields?: readonly { id: string; value: string }[] | undefined
}) {
  const { label } = barcodePrintLayout(settings)
  const length = (mm: number) => `${mm * 100 / label.width}cqw`
  const pattern = barcodePattern(code)
  const barHeight = label.height < 30 ? 7 : 12
  const values = [
    { id: 'businessName', value: businessName, style: settings.fields.businessName },
    { id: 'itemCode', value: code, style: settings.fields.itemCode },
    { id: 'itemName', value: name, style: settings.fields.itemName },
    { id: 'sellingPrice', value: 'SP: ' + formatINR(sale), style: settings.fields.sellingPrice },
    ...Object.entries(settings.customFields).map(([id, style]) => ({
      id, style, value: customFields.find(field => field.id === id)?.value,
    })),
  ]
  const visible = values.filter(({ style, value }) => style.visible && value)
  const textHeight = visible.reduce((total, { style }) => total + style.size / 22 * 8 * 25.4 / 72, 0)
  const scale = Math.min(1, (label.height - barHeight - 3 - visible.length * 0.35) / (textHeight || 1))
  const text = ({ id, style, value }: typeof values[number]) =>
    <span key={id} style={{
      width: '100%', lineHeight: 1, fontSize: length(style.size / 22 * 8 * 25.4 / 72 * scale),
      fontWeight: style.bold ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    }}>{value}</span>

  return <div className="inventory-barcode-label" style={{
    boxSizing: 'border-box', containerType: 'inline-size', width: '100%', aspectRatio: label.width / label.height,
    padding: 0, color: '#000', background: '#fff', display: 'block', overflow: 'hidden',
  }}>
    <div style={{
      boxSizing: 'border-box', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center',
      alignItems: 'center', padding: length(1), gap: length(0.35), textAlign: 'center', fontFamily: 'Arial, sans-serif',
    }}>
      {visible.filter(field => field.id === 'businessName').map(text)}
      {barcodeFitsLabel(pattern, label.width) && <BarcodeGraphic code={code} pattern={pattern}
        width={length(Math.min(label.width - 2, barcodeModules(pattern) * 0.34))} height={length(barHeight)} />}
      {visible.filter(field => field.id !== 'businessName').map(text)}
    </div>
  </div>
}
