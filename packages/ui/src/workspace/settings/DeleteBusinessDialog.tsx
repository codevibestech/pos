import { PendingButton } from '../../components/AsyncState.tsx';
import type { ActionResult } from '../types.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useRef, useState } from 'react'
import { Skull, TriangleAlert } from 'lucide-react'
import { Modal } from '../../components/Modal.tsx'
import './delete-business-dialog.css'
import { FormInput } from '../../components/FormControls.tsx'

export default function DeleteBusinessDialog({ businessName, onClose, onDelete, preview = false }: { preview?: boolean; businessName: string; onClose: () => void; onDelete: () => ActionResult }) {
  const action = useUIAction()
  const intent = useRef({})
  const [agreed, setAgreed] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  return <Modal title="Delete Business" onClose={() => { if (!action.pending) onClose() }} className="delete-business-dialog">
    <div className="delete-business-scroll">
      <div className="delete-business-warning"><TriangleAlert size={76} strokeWidth={1.8} aria-hidden="true" /><h3>WARNING</h3><p>Your business will be permanently<br className="delete-business-linebreak" /> deleted &amp; cannot be restored!</p></div>
      <div className="delete-business-content">
        <p>If you choose to proceed with this, <strong>all Transactions, Parties, Items associated to {businessName} will be deleted permanently and we will not be able to restore it</strong></p>
        <p className="delete-business-name">Business : {businessName}</p>
        <label className="delete-business-agreement"><FormInput type="checkbox" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); setConfirmed(false) }} />I hereby agree to delete my business</label>
        {confirmed && <p role="status" className="delete-business-status">{preview ? 'Preview only. Your business has not been deleted.' : 'Business deleted.'}</p>}
        <PendingButton pending={action.pending} className="delete-business-confirm" type="button" disabled={!agreed || confirmed || action.pending} onClick={() => { if (agreed) void action.run(async () => { if (await onDelete() === false) return false; setConfirmed(true); return true }, intent.current) }}><Skull size={20} aria-hidden="true" />Delete business</PendingButton>
      </div>
    </div>
  </Modal>
}
