import { useRef, useState } from 'react'

import { BUSINESS_TYPES, INDUSTRY_TYPES, REGISTRATION_TYPES } from '@pos/contracts'
import { Modal, SearchSelect, toast, useUnsavedClose } from '@pos/ui'
import './create-business-dialog.css'

export default function CreateBusinessDialog({ onClose }: { onClose: () => void }) {
  const formRef = useRef<HTMLFormElement>(null)
  const [name, setName] = useState('')
  const [businessType, setBusinessType] = useState('')
  const [industry, setIndustry] = useState('')
  const [registration, setRegistration] = useState('')
  const [saved, setSaved] = useState(false)


  const saveBusiness = () => {
    const nameInput = formRef.current?.querySelector<HTMLInputElement>('input[placeholder="Enter business name"]')
    nameInput?.setCustomValidity(name.trim() ? '' : 'Enter the business name.')
    if (!formRef.current?.reportValidity()) return false
    if (!registration) { toast.warning('Select an incorporation type.'); return false }
    setSaved(true)
    toast.success('Business details saved for preview.')
    return true
  }
  const dirty = !saved && Boolean(name || businessType || industry || registration)
  const closeGuard = useUnsavedClose({ dirty, onClose, onSave: saveBusiness })
  return (<>
    <Modal title="Create Business" className="create-business-dialog" onClose={closeGuard.requestClose}>
      <form ref={formRef} id="create-business-form" className="create-business-body" onSubmit={(event) => { event.preventDefault(); saveBusiness() }}>
        <p className="create-business-caption">Have more than 1 business?<br />Easily manage all your businesses in one place</p>
        <label className="create-business-field">Business Name <span className="create-business-required">*</span><input autoFocus required maxLength={200} placeholder="Enter business name" value={name} onChange={(event) => { event.target.setCustomValidity(''); setName(event.target.value); setSaved(false) }} /></label>
        <label className="create-business-field">Business Type<select value={businessType} onChange={(event) => { setBusinessType(event.target.value); setSaved(false) }}><option value="">Select</option>{BUSINESS_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <SearchSelect label="Industry Type" options={INDUSTRY_TYPES} value={industry} onChange={(value) => { setIndustry(value); setSaved(false) }} />
        <SearchSelect label="Incorporation Type" required options={REGISTRATION_TYPES} value={registration} onChange={(value) => { setRegistration(value); setSaved(false) }} />
        {saved && <p className="create-business-preview" role="status">Business details saved for this preview.</p>}
      </form>
      <footer className="create-business-footer"><button type="button" onClick={closeGuard.requestClose}>Cancel</button><button className="create-business-submit" type="submit" form="create-business-form" disabled={!name.trim() || !registration || saved}>Save</button></footer>
    </Modal>{closeGuard.confirmation}</>
  )
}
