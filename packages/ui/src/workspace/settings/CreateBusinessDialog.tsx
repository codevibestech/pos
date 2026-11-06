import type { NewBusinessInput, ActionResult } from '../types.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useMemo, useRef, useState } from 'react'

import { BUSINESS_TYPES, INDUSTRY_TYPES, REGISTRATION_TYPES } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { SearchSelect } from '../../components/SearchSelect.tsx'
import { toast } from '../../store/toastStore.ts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import './create-business-dialog.css'

export default function CreateBusinessDialog({ onClose, onSave, preview = false, unavailableReason }: { unavailableReason?: string; preview?: boolean; onClose: () => void; onSave: (value: NewBusinessInput) => ActionResult }) {
  const action = useUIAction()
  const formRef = useRef<HTMLFormElement>(null)
  const [name, setName] = useState('')
  const [businessType, setBusinessType] = useState('')
  const [industry, setIndustry] = useState('')
  const [registration, setRegistration] = useState('')
  const [saved, setSaved] = useState(false)
  const value = useMemo(() => ({ name: name.trim(), businessType, industry, registration }), [name, businessType, industry, registration])


  const saveBusiness = async () => {
    if (unavailableReason) { toast.warning(unavailableReason); return false }
    const nameInput = formRef.current?.querySelector<HTMLInputElement>('input[placeholder="Enter business name"]')
    nameInput?.setCustomValidity(name.trim() ? '' : 'Enter the business name.')
    if (!formRef.current?.reportValidity()) return false
    if (!registration) { toast.warning('Select an incorporation type.'); return false }
    if (!await action.run(() => onSave(value), value)) return false
    setSaved(true)
    return true
  }
  const dirty = !saved && Boolean(name || businessType || industry || registration)
  const closeGuard = useUnsavedClose({ dirty, onClose: () => { if (!action.pending) onClose() }, onSave: saveBusiness, savingDisabled: action.pending || Boolean(unavailableReason) })
  return (<>
    <Modal title="Create Business" className="create-business-dialog" onClose={closeGuard.requestClose}>
      <form inert={action.pending} ref={formRef} id="create-business-form" className="create-business-body" onSubmit={(event) => { event.preventDefault(); saveBusiness() }}>
        <p className="create-business-caption">Have more than 1 business?<br />Easily manage all your businesses in one place</p>
        <label className="create-business-field">Business Name <span className="create-business-required">*</span><input autoFocus required maxLength={200} placeholder="Enter business name" value={name} onChange={(event) => { event.target.setCustomValidity(''); setName(event.target.value); setSaved(false) }} /></label>
        <label className="create-business-field">Business Type<select value={businessType} onChange={(event) => { setBusinessType(event.target.value); setSaved(false) }}><option value="">Select</option>{BUSINESS_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <SearchSelect label="Industry Type" options={INDUSTRY_TYPES} value={industry} onChange={(value) => { setIndustry(value); setSaved(false) }} />
        <SearchSelect label="Incorporation Type" required options={REGISTRATION_TYPES} value={registration} onChange={(value) => { setRegistration(value); setSaved(false) }} />
        {unavailableReason && <p className="create-business-preview" role="status">{unavailableReason}</p>}
        {saved && <p className="create-business-preview" role="status">{preview ? 'Business details saved for this preview.' : 'Business details saved.'}</p>}
      </form>
      <footer className="create-business-footer"><button type="button" onClick={closeGuard.requestClose}>Cancel</button><button className="create-business-submit" type="submit" form="create-business-form" disabled={Boolean(unavailableReason) || !name.trim() || !registration || saved || action.pending}>Save</button></footer>
    </Modal>{closeGuard.confirmation}</>
  )
}
