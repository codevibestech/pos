import { Button } from "../../components/Button.tsx";
import type { BarcodePrintSettings } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { BarcodeLabel } from '../../components/BarcodeLabel.tsx'
import { Link } from 'react-router-dom'
import { Info } from 'lucide-react'
import '../parties/party-dialog.css'

export function ViewBarcodePreview({ businessName, item, onClose, printHref, settings }: {
  businessName: string
  item: { name: string; code: string; sale: number; customFields?: { id: string; value: string }[] | undefined }
  settings?: BarcodePrintSettings | undefined
  onClose: () => void
  printHref?: string | undefined
}) {
  return <Modal title="View Barcode" className="party-shipping-dialog inventory-barcode-dialog" onClose={onClose}>
    <div className="inventory-barcode-body">
      <BarcodeLabel businessName={businessName} settings={settings} {...item} />
      {printHref ? <p className="party-custom-note"><Info size={15} aria-hidden="true" /> Customise your barcode from
        <Link className="text-primary-deep" to="/app/settings/print-settings?tab=barcode" onClick={onClose}>Barcode Settings</Link>
      </p> : <p className="party-custom-note">Label preview.</p>}
    </div>
    <footer className="party-dialog-footer party-settings-footer">
      <Button type="button" onClick={onClose}>{printHref ? 'Cancel' : 'Close'}</Button>
      {printHref && <Link className="inventory-barcode-print" to={printHref} onClick={onClose}>Print</Link>}
    </footer>
  </Modal>
}
