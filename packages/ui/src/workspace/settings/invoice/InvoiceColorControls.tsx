import { Button } from "../../../components/Button.tsx";
import { INVOICE_COLORS } from '@pos/contracts'
import { FormInput } from '../../../components/FormControls.tsx'

export function InvoiceColorControls({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <><fieldset className="invoice-swatches"><legend>Select color</legend>{INVOICE_COLORS.map((color) => <Button type="button" key={color} style={{ background: color }} aria-label={`Use ${color}`} aria-pressed={value === color} onClick={() => onChange(color)}>{value === color ? '✓' : ''}</Button>)}</fieldset>
    <label>Custom accent<FormInput type="color" value={value} onChange={(event) => onChange(event.target.value)} /></label></>
}
