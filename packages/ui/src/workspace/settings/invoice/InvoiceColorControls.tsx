import { INVOICE_COLORS } from '@pos/contracts'

export function InvoiceColorControls({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <><fieldset className="invoice-swatches"><legend>Select color</legend>{INVOICE_COLORS.map((color) => <button type="button" key={color} style={{ background: color }} aria-label={`Use ${color}`} aria-pressed={value === color} onClick={() => onChange(color)}>{value === color ? '✓' : ''}</button>)}</fieldset>
    <label>Custom accent<input type="color" value={value} onChange={(event) => onChange(event.target.value)} /></label></>
}
