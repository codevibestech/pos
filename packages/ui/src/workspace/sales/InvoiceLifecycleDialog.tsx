import { Button } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { definitiveWriteRejection } from '@pos/api-client'
import { useMemo, useRef, useState } from 'react'
import { Info, Trash2 } from 'lucide-react'
import { uuidv7 } from 'uuidv7'
import { cancelTransactionSchema, type CancelTransactionInput } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { workspaceButton, workspaceField } from '../workspaceControls.ts'
import './invoice-item-picker.css'
import { FormSelect, FormTextarea } from '../../components/FormControls.tsx'

export type CancelInvoice = (id: string, input: CancelTransactionInput) => Promise<void>
const reasons = ['Order Cancelled', 'Duplicate entry', 'Wrong entry', 'Other']
const button = workspaceButton + ' enabled:cursor-pointer font-medium'

export function InvoiceLifecycleDialog({ mode, id, canCancel, documentName = 'sales invoice', onCancelInvoice, onClose, onChooseCancel }: {
  documentName?: string;
  mode: 'cancel' | 'delete'; id: string; canCancel: boolean; onCancelInvoice?: CancelInvoice | undefined
  onClose: () => void; onChooseCancel: () => void
}) {
  const action = useUIAction()
  const [reason, setReason] = useState('')
  const [other, setOther] = useState('')
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const submitted = useRef<CancelTransactionInput | null>(null)
  const [intent] = useState(() => ({
    id: uuidv7(), mutationId: uuidv7(),
    date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
  }))
  const close = () => { if (!action.pending) onClose() }
  const details = reason === 'Other' ? other.trim() : reason
  const revision = useMemo(() => ({}), [details])
  if (mode === 'delete') return <Modal title={'Delete this ' + documentName + '?'} className="invoice-picker" onClose={close}>
    <div className="grid justify-items-center gap-3 p-5 text-center">
      <Trash2 size={36} className="text-danger" aria-hidden="true" />
      <p>Permanent deletion is unavailable for posted invoices. Cancellation preserves the invoice number and history.</p>
    </div>
    <footer className="invoice-picker-footer">
      <Button className={button} type="button" onClick={close}>Go Back</Button>
      <Button className={button + ' bg-primary/10 text-primary-deep'} type="button" disabled={!canCancel} onClick={onChooseCancel}>Cancel Invoice</Button>
    </footer>
  </Modal>
  return <Modal title="Are you sure you want to cancel this?" className="invoice-picker" onClose={close}>
    <WorkspaceForm noValidate={false} onSubmit={() => {
      if (!canCancel || !onCancelInvoice || (!details && !submitted.current)) return
      void action.run(async () => {
        setError('')
        try {
          submitted.current ??= cancelTransactionSchema.parse({ ...intent, reason: details })
          await onCancelInvoice(id, submitted.current)
          onClose()
          return true
        } catch (error) {
          const definite = definitiveWriteRejection(error)
          if (definite) { submitted.current = null; setUncertain(false) } else setUncertain(true)
          setError(error instanceof Error ? error.message : 'Could not cancel the invoice.')
          return false
        }
      }, revision)
    }}>
      <div className="grid gap-4 p-4">
        <p className="text-ink-muted">Cancellation is irreversible.</p>
        <label className="grid gap-1">Reason for cancellation <FormSelect className={workspaceField} required disabled={action.pending || uncertain} value={reason} onChange={event => setReason(event.target.value)}>
          <option value="">Select</option>{reasons.map(value => <option key={value}>{value}</option>)}
        </FormSelect></label>
        {reason === 'Other' && <label className="grid gap-1">Describe the reason<FormTextarea className="rounded border border-border p-2" required maxLength={1000} disabled={action.pending || uncertain} value={other} onChange={event => setOther(event.target.value)} /></label>}
        <p className="flex items-start gap-2 rounded bg-amber-50 p-3"><Info size={17} className="shrink-0" />Cancel any linked returns and allocated payments first. Cancelling the invoice may change the party balance.</p>
        {!canCancel && <p className="text-ink-muted">Cancellation is unavailable for this invoice.</p>}
        {error && <p role="alert" className="text-danger">{error}</p>}
        {uncertain && <p>Result unconfirmed. Retry cancellation with the original reason, or reload to check the invoice status.</p>}
      </div>
      <footer className="invoice-picker-footer">
        <Button className={button} type="button" disabled={action.pending} onClick={close}>Close</Button>
        <Button className={button + ' bg-primary text-white'} type="submit" disabled={!canCancel || !details || action.pending}>{action.pending ? 'Cancelling…' : 'Cancel Invoice'}</Button>
      </footer>
    </WorkspaceForm>
  </Modal>
}
