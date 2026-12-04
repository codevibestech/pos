import { Button } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { PendingButton } from '../../components/AsyncState.tsx';
import { uuidv7 } from 'uuidv7'
import { useFormValidation } from '../../hooks/useFormValidation.ts'
import type { NewBusinessInput, ActionResult } from '../types.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useMemo, useRef, useState } from 'react'

import { businessCreationDraftSchema, BUSINESS_TYPES, INDUSTRY_TYPES, REGISTRATION_TYPES, type BusinessCreationDraft } from '@pos/contracts'
import { Modal } from '../../components/Modal.tsx'
import { SearchSelect } from '../../components/SearchSelect.tsx'
import { toast } from '../../store/toastStore.ts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import './create-business-dialog.css'
import { FormInput, FormSelect } from '../../components/FormControls.tsx'

export default function CreateBusinessDialog({ onClose, onSave, preview = false, unavailableReason, initialDraft, catalogs, live = false }: { initialDraft?: BusinessCreationDraft; catalogs?: { businessTypes: readonly {id:string;label:string}[];industryTypes: readonly {id:string;label:string}[];registrationTypes: readonly {id:string;label:string}[] }; live?: boolean; unavailableReason?: string; preview?: boolean; onClose: () => void; onSave: (value: NewBusinessInput) => ActionResult }) {
  const action = useUIAction()
  const formRef = useRef<HTMLFormElement>(null)
  const [name, setName] = useState(initialDraft?.name ?? '')
  const [businessType, setBusinessType] = useState(initialDraft?.businessType ?? '')
  const [industry, setIndustry] = useState(initialDraft?.industry ?? '')
  const [registration, setRegistration] = useState(initialDraft?.registration ?? '')
  const [ids] = useState(() => ({id:initialDraft?.id ?? uuidv7(),mutationId:initialDraft?.mutationId ?? uuidv7()}))
  const [locked,setLocked]=useState(Boolean(initialDraft))
  const [saved, setSaved] = useState(false)
  const value = useMemo(() => ({ ...ids, name: name.trim(), businessType, industry, registration }), [ids, name, businessType, industry, registration])


  const validation=useFormValidation(businessCreationDraftSchema,value)
  const saveBusiness = async () => {
    if (unavailableReason) { toast.warning(unavailableReason); return false }
    const parsed=validation.validate()
    if(!parsed){formRef.current?.querySelector<HTMLElement>('[name="'+validation.firstError+'"]')?.focus();return false}
    if(live)setLocked(true)
    if (!await action.run(() => onSave(parsed), value)) return false
    setSaved(true)
    if (live) {
      toast.success('Business created and details saved.')
      onClose()
    }
    return true
  }
  const dirty = !saved && Boolean(name || businessType || industry || registration)
  const closeGuard = useUnsavedClose({ dirty, onClose: () => { if (!action.pending) onClose() }, onSave: saveBusiness, savingDisabled: action.pending || Boolean(unavailableReason) })
  return (<>
    <Modal title="Create Business" className="create-business-dialog" onClose={closeGuard.requestClose}>
      <WorkspaceForm noValidate inert={action.pending} ref={formRef} id="create-business-form" className="create-business-body" onSubmit={() => { saveBusiness() }}>
        <p className="create-business-caption">Have more than 1 business?<br />Easily manage all your businesses in one place</p>
        <fieldset disabled={live && locked} className="create-business-fields">
        <label className="create-business-field"><span className="outlined-field-caption">Business Name <span className="create-business-required">*</span></span><FormInput name="name" aria-invalid={!!validation.errors.name} autoFocus required maxLength={200} placeholder="Enter business name" value={name} onChange={(event) => { event.target.setCustomValidity(''); setName(event.target.value); setSaved(false) }} /></label>
        <label className="create-business-field"><span className="outlined-field-caption">Business Type</span><FormSelect name="businessType" aria-invalid={!!validation.errors.businessType} value={businessType} onChange={(event) => { setBusinessType(event.target.value); setSaved(false) }}><option value="">Select</option>{(catalogs?.businessTypes ?? BUSINESS_TYPES).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</FormSelect></label>
        <SearchSelect name="industry" invalid={!!validation.errors.industry} label="Industry Type" options={catalogs?.industryTypes ?? INDUSTRY_TYPES} value={industry} onChange={(value) => { setIndustry(value); setSaved(false) }} />
        <SearchSelect name="registration" invalid={!!validation.errors.registration} label="Incorporation Type" required options={catalogs?.registrationTypes ?? REGISTRATION_TYPES} value={registration} onChange={(value) => { setRegistration(value); setSaved(false) }} />
        </fieldset>
        {Object.entries(validation.errors).map(([field,message])=><p key={field} role="alert" className="text-danger">{message}</p>)}
        {live && locked && !saved && <p role="status">Retry uses this same business draft. Details stay locked until creation completes.</p>}
        {unavailableReason && <p className="create-business-preview" role="status">{unavailableReason}</p>}
        {saved && <p className="create-business-preview" role="status">{preview ? 'Business details saved for this preview.' : 'Business details saved.'}</p>}
      </WorkspaceForm>
      <footer className="create-business-footer"><Button type="button" onClick={closeGuard.requestClose}>Cancel</Button><PendingButton pending={action.pending} className="create-business-submit" type="submit" form="create-business-form" disabled={Boolean(unavailableReason) || !name.trim() || !registration || saved || action.pending}>Save</PendingButton></footer>
    </Modal>{closeGuard.confirmation}</>
  )
}
