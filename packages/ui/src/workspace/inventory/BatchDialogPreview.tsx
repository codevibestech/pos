import { Button } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { useState } from 'react'
import { calendarDaySchema, MAIN_GODOWN } from '@pos/contracts'
import { formatScaledInteger, parseScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

export type BatchRowPreview = {
  number: string; expiryDate: string; manufacturingDate: string
  created: string; date: string; sale: number; purchase: number; quantity: number; openingQuantity?: number
}

export function BatchDialogPreview({ initial, numbers, unit, onClose, onSave }: {
  initial: BatchRowPreview | null
  numbers: readonly string[]
  unit: string
  onClose: () => void
  onSave: (row: BatchRowPreview) => void
}) {
  const [today] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  const [draft, setDraft] = useState(() => ({
    number: initial?.number ?? '', sale: formatScaledInteger(initial?.sale ?? 0, 2),
    purchase: formatScaledInteger(initial?.purchase ?? 0, 2), quantity: formatScaledInteger(initial?.openingQuantity ?? initial?.quantity ?? 0, 3),
    date: initial?.date ?? today, expiryDate: initial?.expiryDate ?? '', manufacturingDate: initial?.manufacturingDate ?? '',
  }))
  const number = draft.number.trim()
  const sale = parseScaledDecimal(draft.sale, 2)
  const purchase = parseScaledDecimal(draft.purchase, 2)
  const quantity = parseScaledDecimal(draft.quantity, 3)
  const duplicate = numbers.some(value => value !== initial?.number && value.toLowerCase() === number.toLowerCase())
  const invalidDates = ((!initial || !!draft.date) && (!calendarDaySchema.safeParse(draft.date).success || draft.date > today)) ||
    [draft.expiryDate, draft.manufacturingDate].some(date => date && !calendarDaySchema.safeParse(date).success) ||
    (!!draft.expiryDate && !!draft.manufacturingDate && draft.expiryDate < draft.manufacturingDate)
  const invalidValues = sale === null || sale < 0 || purchase === null || purchase < 0 || quantity === null || (!initial && quantity < 0)
  const valid = !!number && !duplicate && !invalidDates && !invalidValues
  function field(key: keyof typeof draft) {
    return { value: draft[key], onChange: (event: React.ChangeEvent<HTMLInputElement>) => setDraft(current => ({ ...current, [key]: event.target.value })) }
  }

  return <Modal title={initial ? 'Edit Batch' : 'Create New Batch'} className="party-shipping-dialog inventory-batch-dialog" onClose={onClose}>
    <WorkspaceForm noValidate={false} className="party-create-form" onSubmit={() => {
      if (valid) onSave({ ...draft, number, sale, purchase, quantity: initial?.quantity ?? quantity, openingQuantity: quantity, created: initial?.created ?? today })
    }}>
      <div className="inventory-batch-fields party-form-grid">
        <label className="party-form-field party-form-wide">Batch No. *<FormInput autoFocus required maxLength={120} placeholder="Ex: ACD/2022/1" {...field('number')} /></label>
        <label className="party-form-field party-form-wide">Sales Price<span className="party-input-group"><span>₹</span><FormInput inputMode="decimal" {...field('sale')} /><span>/{unit}</span><span>With Tax</span></span></label>
        <label className="party-form-field party-form-wide">Purchase Price<span className="party-input-group"><span>₹</span><FormInput inputMode="decimal" {...field('purchase')} /><span>With Tax</span></span></label>
        <label className="party-form-field">Opening Stock<FormInput inputMode="decimal" disabled={!!initial} {...field('quantity')} /></label>
        <label className="party-form-field">As of Date<FormInput type="date" required={!initial} max={today} readOnly={!!initial} {...field('date')} /></label>
        <label className="party-form-field">Exp. Date<FormInput type="date" min={draft.manufacturingDate || undefined} {...field('expiryDate')} /></label>
        <label className="party-form-field">Mfg Date<FormInput type="date" max={draft.expiryDate || undefined} {...field('manufacturingDate')} /></label>
        {(duplicate || invalidDates || invalidValues) && <p className="party-form-error party-form-wide" role="alert">{duplicate ? 'This batch number already exists.' : invalidDates ? 'Check the opening date and ensure expiry follows manufacturing.' : 'Enter valid, non-negative prices and opening quantity.'}</p>}
      </div>
      <footer className="party-dialog-footer party-settings-footer"><Button type="button" onClick={onClose}>Cancel</Button><Button type="submit" className="party-dialog-save" disabled={!valid}>Save</Button></footer>
    </WorkspaceForm>
  </Modal>
}

export function TransferBatchPreview({ title, unit, onClose }: { title: string; unit: string; onClose: () => void }) {
  const [today] = useState(() => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date()))
  return <Modal title={title} className="party-shipping-dialog inventory-batch-dialog" onClose={onClose}>
    <div className="inventory-batch-fields">
      <label className="party-form-field">Date *<FormInput type="date" defaultValue={today} max={today} /></label>
      <label className="party-form-field">Transfer From *<FormSelect defaultValue=""><option value="">Select Godown</option><option value={MAIN_GODOWN}>Main Godown</option></FormSelect></label>
      <label className="party-form-field">Set Quantity *<span className="party-input-group"><FormInput inputMode="decimal" placeholder="Ex: 50" /><span>{unit}</span></span></label>
      <label className="party-form-field">Transfer To *<FormSelect disabled><option>Select Godown</option></FormSelect></label>
      <p className="text-ink-muted">A second godown is required to transfer stock.</p>
    </div>
    <footer className="party-dialog-footer party-settings-footer"><Button type="button" onClick={onClose}>Cancel</Button><Button type="button" className="party-dialog-save" disabled>Transfer</Button></footer>
  </Modal>
}
