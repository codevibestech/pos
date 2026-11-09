import { Barcode, Info } from 'lucide-react'
import { formatINR } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import '../parties/party-dialog.css'

export function ViewBarcodePreview({ businessName, item, onClose }: {
  businessName: string
  item: { name: string; code: string; sale: number }
  onClose: () => void
}) {
  return <Modal title="View Barcode" className="party-shipping-dialog inventory-barcode-dialog" onClose={onClose}>
    <div className="inventory-barcode-body">
      <div className="party-form-card inventory-barcode-label">
        <strong>{businessName}</strong>
        <Barcode size={72} aria-hidden="true" />
        <span>{item.code}</span>
        <span>{item.name}</span>
        <span>SP: {formatINR(item.sale)}</span>
      </div>
      <p className="party-custom-note"><Info size={15} /> Label preview. Barcode generation, settings and printing are pending.</p>
    </div>
    <footer className="party-dialog-footer party-settings-footer">
      <button type="button" onClick={onClose}>Cancel</button>
      <button type="button" className="party-dialog-save" disabled>Print</button>
    </footer>
  </Modal>
}
