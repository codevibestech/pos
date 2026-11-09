import { PendingButton } from '../../../components/AsyncState.tsx';
import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { uuidv7 } from 'uuidv7'
import { bankAccountPreviewDraftSchema, type BankAccountPreviewDraft } from '@pos/contracts'
import { Modal } from '../../../components/Modal.tsx'
import { UnsavedDraftScope } from '../../../components/UnsavedDraftScope.tsx'
import { useFormValidation } from '../../../hooks/useFormValidation.ts'
import { useUnsavedClose } from '../../../hooks/useUnsavedClose.tsx'
import { useUIAction } from '../../../hooks/useUIAction.ts'
import { useWorkspaceUI } from '../../useWorkspaceUI.ts'

function localDay() {
  const date = new Date()
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function focusError(form: HTMLFormElement | null, path: string | undefined) {
  Array.from(form?.querySelectorAll<HTMLElement>('[name]') ?? []).find((input) => input.getAttribute('name') === path)?.focus()
}

export function InvoiceBankAccountDialog({ onCreated, onClose }: { onCreated: (id: string) => void; onClose: () => void }) {
  const adapter = useWorkspaceUI()
  const [id] = useState(uuidv7)
  const [baseline] = useState<BankAccountPreviewDraft>(() => ({ name: '', openingBalance: '', asOfDate: localDay(), addBankDetails: true, number: '', confirmNumber: '', holder: '', ifsc: '', bank: '', branch: '', upi: '' }))
  const [draft, setDraft] = useState(baseline)
  const formRef = useRef<HTMLFormElement>(null)
  const validation = useFormValidation(bankAccountPreviewDraftSchema, draft)
  const action = useUIAction()
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline)
  const save = async () => {
    const parsed = validation.validate()
    if (!parsed) { requestAnimationFrame(() => focusError(formRef.current, validation.firstError)); return false }
    const accepted = await action.run(() => adapter.createInvoiceBankAccount(id, parsed), draft)
    if (accepted) { onCreated(id); onClose() }
    return accepted
  }
  const guard = useUnsavedClose({ dirty, onClose, onSave: save, savingDisabled: action.pending })
  const close = () => { if (!action.pending) guard.requestClose() }
  const input = (key: Exclude<keyof BankAccountPreviewDraft, 'addBankDetails'>, label: string, placeholder: string, required = false, type = 'text') => <label><span className="outlined-field-caption">{label}{required && <span className="invoice-required"> *</span>}</span><input name={key} type={type} required={required} maxLength={['number', 'confirmNumber'].includes(key) ? 34 : key === 'ifsc' ? 11 : 200} placeholder={placeholder} value={draft[key]} inputMode={['number', 'confirmNumber', 'openingBalance'].includes(key) ? 'decimal' : undefined} aria-invalid={Boolean(validation.errors[key])} aria-describedby={validation.errors[key] ? `invoice-bank-${key}-error` : undefined} onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />{validation.errors[key] && <small className="invoice-error" id={`invoice-bank-${key}-error`}>{validation.errors[key]}</small>}</label>
  return createPortal(<UnsavedDraftScope dirty={dirty} onSave={save} onDiscard={onClose} savingDisabled={action.pending}><Modal title="Add Bank Account" className="invoice-payment-dialog" onClose={close}>
    <form ref={formRef} noValidate onBlurCapture={validation.onBlur} inert={action.pending} onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); void save() }}>
      <div className="invoice-payment-dialog-body">
        {input('name', 'Account Name', 'ex: Personal Account', true)}
        <div className="invoice-control-grid">{input('openingBalance', 'Opening Balance (₹)', 'ex: 10000.00')}{input('asOfDate', 'As of Date', '', true, 'date')}</div>
        <label className="invoice-bank-toggle"><span>Add Bank Details</span><input type="checkbox" role="switch" checked={draft.addBankDetails} onChange={(e) => setDraft({ ...draft, addBankDetails: e.target.checked })} /></label>
        {draft.addBankDetails && <div className="invoice-control-grid">{input('number', 'Bank Account Number', 'ex: 123456789157950', true)}{input('confirmNumber', 'Re-enter Bank Account Number', 'Re-enter account number', true)}{input('holder', "Account Holder's Name", 'ex: Elisa Wolf', true)}{input('ifsc', 'IFSC Code', 'ex: HDFC0000075', true)}{input('bank', 'Bank Name', 'ex: HDFC', true)}{input('branch', 'Branch Name', 'ex: Old Madras', true)}{input('upi', 'UPI ID', 'ex: business@bank')}</div>}
        <p className="invoice-help">Preview account only. Opening balance is retained for this session without posting a ledger entry.</p>
      </div><footer><button type="button" onClick={close} disabled={action.pending}>Cancel</button><PendingButton pending={action.pending} type="submit" className="invoice-primary" disabled={action.pending}>Save</PendingButton></footer>
    </form>
  </Modal>{guard.confirmation}</UnsavedDraftScope>, document.body)
}

