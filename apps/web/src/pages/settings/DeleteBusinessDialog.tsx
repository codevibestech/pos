import { useState } from 'react'
import { Skull, TriangleAlert } from 'lucide-react'
import { Modal } from '@pos/ui'
import './delete-business-dialog.css'

export default function DeleteBusinessDialog({ businessName, onClose }: { businessName: string; onClose: () => void }) {
  const [agreed, setAgreed] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  return <Modal title="Delete Business" onClose={onClose} className="delete-business-dialog">
    <div className="delete-business-scroll">
      <div className="delete-business-warning"><TriangleAlert size={76} strokeWidth={1.8} aria-hidden="true" /><h3>WARNING</h3><p>Your business will be permanently<br className="delete-business-linebreak" /> deleted &amp; cannot be restored!</p></div>
      <div className="delete-business-content">
        <p>If you choose to proceed with this, <strong>all Transactions, Parties, Items associated to {businessName} will be deleted permanently and we will not be able to restore it</strong></p>
        <p className="delete-business-name">Business : {businessName}</p>
        <label className="delete-business-agreement"><input type="checkbox" checked={agreed} onChange={(event) => { setAgreed(event.target.checked); setConfirmed(false) }} />I hereby agree to delete my business</label>
        {confirmed && <p role="status" className="delete-business-status">Preview only. Your business has not been deleted.</p>}
        <button className="delete-business-confirm" type="button" disabled={!agreed || confirmed} onClick={() => { if (agreed) setConfirmed(true) }}><Skull size={20} aria-hidden="true" />Delete business</button>
      </div>
    </div>
  </Modal>
}
