import { useState } from 'react'
import { Package, Server } from 'lucide-react'
import { Modal } from '../../components/Modal.tsx'
import '../parties/party-dialog.css'

const basicOptions = [
  ['Enable Item Batching & Expiry', 'Track manufacturing and expiry dates for each batch', true],
  ['Alert Before Expiry', 'Show an alert before a batch expires', true],
  ['Enable Serial Number/IMEI', 'Track items by serial number or IMEI', true],
  ['MRP', '', false],
  ['Wholesale Price', '', false],
  ['Party Wise Item Price', 'Set custom selling prices for individual parties', false],
] as const

export function ItemSettingsPreview({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState('basic')

  return <Modal title="Item Settings" className="party-create-dialog party-settings-dialog" onClose={onClose}>
    <div className="party-create-form">
      <div className="party-dialog-layout">
        <nav className="party-section-nav" aria-label="Item settings sections">
          <button type="button" aria-current={section === 'basic' ? 'step' : undefined} onClick={() => setSection('basic')}><Package size={20} />Basic Details</button>
          <button type="button" aria-current={section === 'custom' ? 'step' : undefined} onClick={() => setSection('custom')}><Server size={20} />Custom Field</button>
        </nav>
        <div className="party-section-content"><div className="party-form-card inventory-settings-fields">
          <p className="text-ink-muted">Preview</p>
          {section === 'basic' ? <>
            <label>Stock Value Calculation <select disabled defaultValue="purchase"><option value="purchase">Purchase Price Without Tax</option></select></label>
            {basicOptions.map(([label, help, checked], index) => <div key={label}>
              <label><span>{label}{help && <small>{help}</small>}</span><input type="checkbox" role="switch" disabled checked={checked} /></label>
              {index === 1 && <label>Expires <input aria-label="Expiry notice in days" disabled value="30 days" /></label>}
              {index === 2 && <label>Custom Field <input aria-label="Serial field label" disabled value="IMEI/Serial No" /></label>}
            </div>)}
          </> : <>
            <h3>Add item custom fields</h3>
            <p className="party-custom-note">Manage invoice column visibility in Invoice Settings.</p>
            <p>Your Custom Fields</p>
            {['batch no.', 'exp. date', 'mfg date'].map(field => <input key={field} aria-label={field} disabled value={field} />)}
            <button type="button" className="party-add-shipping" disabled>+ Add New Field</button>
          </>}
        </div></div>
      </div>
      <footer className="party-dialog-footer party-settings-footer">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="button" className="party-dialog-save" disabled>Save</button>
      </footer>
    </div>
  </Modal>
}
