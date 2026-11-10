import { Modal } from '../../components/Modal.tsx'
import { BarcodeLabel } from '../../components/BarcodeLabel.tsx'
import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'
import '../parties/party-dialog.css'

export function ViewBarcodePreview({ businessName, item, onClose, printHref }: {
  businessName: string
  item: { name: string; code: string; sale: number }
  onClose: () => void
  printHref?: string | undefined
}) {
  return <Modal title="View Barcode" className="party-shipping-dialog inventory-barcode-dialog" onClose={onClose}>
    <div className="inventory-barcode-body">
      <BarcodeLabel businessName={businessName} {...item} />
      {printHref ? <p className="party-custom-note"><Info size={15} aria-hidden="true" /> Customise your barcode from
        <Link className="text-primary-deep" to="/app/settings/print-settings?tab=barcode" onClick={onClose}>Barcode Settings</Link>
      </p> : <p className="party-custom-note">Label preview.</p>}
    </div>
    <footer className="party-dialog-footer party-settings-footer">
      <button type="button" onClick={onClose}>{printHref ? 'Cancel' : 'Close'}</button>
      {printHref && <Link className="inventory-barcode-print" to={printHref} onClick={onClose}>Print</Link>}
    </footer>
  </Modal>
}
