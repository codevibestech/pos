import { useUIAction } from '../../hooks/useUIAction.ts'
import { emptyBusinessSettings } from '../types.ts'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { useNavigate } from 'react-router-dom'
import { useCallback, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { CalendarDays, ImagePlus, Keyboard, MessageCircle, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import { BUSINESS_TYPES, INDUSTRY_TYPES, REGISTRATION_TYPES } from '@pos/contracts'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'
import { UnsavedNavigation } from '../../components/UnsavedNavigation.tsx'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { MultiSelect } from '../../components/MultiSelect.tsx'
import { toast } from '../../store/toastStore.ts'

import { useImagePreview } from '../../hooks/useImagePreview.ts'
import './company-settings.css'
import CreateBusinessDialog from './CreateBusinessDialog.tsx'
import DeleteBusinessDialog from './DeleteBusinessDialog.tsx'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="business-field"><span>{label}</span>{children}</label>
}

export default function CompanySettingsView() {
  const navigate = useNavigate()
  const preview = useWorkspaceUI()
  const action = useUIAction()
  const formRef = useRef<HTMLFormElement>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const toggleShortcuts = useCallback(() => setShortcutsOpen((current) => !current), [])
  const [deleteBusinessOpen, setDeleteBusinessOpen] = useState(false)
  const [createBusinessOpen, setCreateBusinessOpen] = useState(false)
  const { currentUser: user } = useWorkspaceUI()
  const initial = preview.saved ?? emptyBusinessSettings(user?.name ?? 'My Business', user?.phone ?? '')
  const [saved, setSaved] = useState(initial.draft)
  const [draft, setDraft] = useState(initial.draft)
  const [types, setTypes] = useState<string[]>(initial.types)
  const [savedTypes, setSavedTypes] = useState<string[]>(initial.types)
  const [logo, setLogo] = useState(initial.images.logo)
  const logoPreview = useImagePreview()
  const signaturePreview = useImagePreview()
  const imagePending = logoPreview.pending || signaturePreview.pending
  const logoInputRef = useRef<HTMLInputElement>(null)
  const [signature, setSignature] = useState(initial.images.signature)
  const [savedImages, setSavedImages] = useState(initial.images)
  const [details, setDetails] = useState(initial.details)
  const [savedDetails, setSavedDetails] = useState(initial.details)
  const [detailLabel, setDetailLabel] = useState('Website')
  const [detailValue, setDetailValue] = useState('')
  const revision = useMemo(() => ({}), [draft, types, logo, signature, details])
  const detailRevision = useMemo(() => ({}), [detailLabel, detailValue])
  const dirty = JSON.stringify({ draft, types, logo, signature, details }) !== JSON.stringify({ draft: saved, types: savedTypes, ...savedImages, details: savedDetails })
  const update = (key: keyof typeof draft, value: string | boolean) => setDraft((current) => ({ ...current, [key]: value }))
  const textInput = (key: keyof typeof draft, placeholder: string, type = 'text') => <input type={type} value={String(draft[key])} placeholder={placeholder} onChange={(event) => update(key, event.target.value)} />
  const addDetail = () => {
    if (!detailLabel.trim() || !detailValue.trim()) return
    void action.run(() => {
      setDetails((current) => [...current, { id: Date.now(), label: detailLabel.trim(), value: detailValue.trim() }])
      setDetailValue('')
    }, detailRevision)
  }
  const goToExport = (email: string) => navigate('/app/settings/tally-export', { state: { email } })
  const saveDraft = async () => {
    if (!dirty && !imagePending && !detailValue.trim()) return true
    if (imagePending || !formRef.current?.reportValidity()) return false
    if (detailValue.trim()) {
      toast.warning('Add the pending business detail before saving.')
      return false
    }
    if (!await action.run(() => preview.save({ draft: { ...draft }, types: [...types], images: { logo, signature }, details: [...details] }), revision)) return false
    setSaved({ ...draft }); setSavedTypes([...types]); setSavedImages({ logo, signature }); setSavedDetails([...details])
    return true
  }
  const discardDraft = () => {
    logoPreview.cancel(); signaturePreview.cancel()
    setDraft(saved); setTypes(savedTypes); setLogo(savedImages.logo); setSignature(savedImages.signature); setDetails(savedDetails); setDetailValue('')
  }
  const hasUnsaved = dirty || imagePending || Boolean(detailValue.trim())
  const cancelGuard = useUnsavedClose({ dirty: hasUnsaved, onClose: () => {}, onSave: saveDraft, onDiscard: discardDraft, savingDisabled: imagePending || action.pending })


  return (
    <section className="business-settings" aria-labelledby="business-heading">
      <header className="business-header">
        <div className="business-heading"><h1 id="business-heading">Business Settings</h1><p>Edit Your Company Settings And Information</p></div>
        <button className="business-create" type="button" onClick={() => setCreateBusinessOpen(true)}>Create new business</button>
        <div className="business-header-actions">
          <div className="business-shortcut"><button className="business-keyboard" type="button" aria-label="Keyboard shortcuts" aria-describedby="business-shortcut-tooltip" aria-expanded={shortcutsOpen} onClick={toggleShortcuts}><Keyboard size={21} /></button><span id="business-shortcut-tooltip" role="tooltip">Press Alt to open or close the shortcuts panel</span></div>
          <button className="business-support" type="button" onClick={() => void action.run(preview.support)}><MessageCircle size={17} /> Chat Support</button>
          <button type="button" onClick={() => void action.run(preview.closeFinancialYear)}><CalendarDays size={17} /> Close Financial Year</button>
          <button type="button" disabled={!dirty && !imagePending && !detailValue.trim()} onClick={cancelGuard.requestClose}>Cancel</button>
          <button className="business-save" type="submit" form="business-form" disabled={(!dirty && !detailValue.trim()) || imagePending || action.pending}>Save Changes</button>
        </div>
      </header>
      <form inert={action.pending} ref={formRef} id="business-form" className="business-scroll" onSubmit={(event) => {
        event.preventDefault()
        void saveDraft()

      }}>
        <div className="business-columns">
          <div className="business-column">
            <div className="business-identity">
              <div className="business-logo">
                <input ref={logoInputRef} className="business-logo-input" aria-label="Upload business logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { logoPreview.read(event.target.files?.[0], setLogo); event.target.value = '' }} />
                {logo ? <>
                  <img src={logo} alt="Business logo preview" />
                  <div className="business-logo-actions">
                    <button type="button" aria-label="Edit business logo" title="Edit logo" onClick={() => logoInputRef.current?.click()}><Pencil size={19} /></button>
                    <button type="button" aria-label="Delete business logo" title="Delete logo" onClick={() => { logoPreview.cancel(); setLogo('') }}><Trash2 size={19} /></button>
                  </div>
                </> : <button className="business-logo-add" type="button" onClick={() => logoInputRef.current?.click()}><ImagePlus size={29} /><span>Add business logo</span></button>}
              </div>
              <Field label="Business Name *"><input required value={draft.name} placeholder="Enter business name" onChange={(event) => update('name', event.target.value)} /></Field>
            </div>
            <div className="business-field-row">
              <Field label="Company Phone Number">{textInput('phone', 'Enter phone number', 'tel')}</Field>
              <Field label="Company E-Mail">{textInput('email', 'Enter company e-mail', 'email')}</Field>
            </div>
            <Field label="Billing Address"><textarea rows={3} value={draft.address} placeholder="Enter Billing Address" onChange={(event) => update('address', event.target.value)} /></Field>
            <div className="business-field-row">
              <Field label="State">{textInput('state', 'Enter State')}</Field>
              <Field label="Pincode"><input inputMode="numeric" maxLength={6} value={draft.pincode} placeholder="Enter Pincode" onChange={(event) => update('pincode', event.target.value)} /></Field>
            </div>
            <Field label="City">{textInput('city', 'Enter City')}</Field>
            <fieldset className="business-gst"><legend>Are you GST Registered?</legend><div className="business-field-row">{['yes', 'no'].map((value) => <label key={value}>{value === 'yes' ? 'Yes' : 'No'}<input type="radio" name="gst" value={value} checked={draft.gst === value} onChange={() => update('gst', value)} /></label>)}</div></fieldset>
            {draft.gst === 'yes' && <Field label="GSTIN">{textInput('gstin', 'Enter GSTIN')}</Field>}
            <div className="business-einvoice"><span>Enable e-Invoicing</span><span className="business-new">New</span><input type="checkbox" role="switch" aria-label="Enable e-Invoicing (coming soon)" disabled /></div>
            <Field label="PAN Number">{textInput('pan', 'Enter your PAN Number')}</Field>
            {(['tds', 'tcs'] as const).map((key) => <label className="business-toggle" key={key}><span>Enable {key.toUpperCase()}</span><input type="checkbox" role="switch" checked={draft[key]} onChange={(event) => update(key, event.target.checked)} /></label>)}
          </div>
          <div className="business-column">
            <div className="business-field-row business-classification">
              <MultiSelect label="Business Type (Select multiple, if applicable)" options={BUSINESS_TYPES} value={types} onChange={setTypes} />
              <Field label="Industry Type"><select value={draft.industry} onChange={(event) => update('industry', event.target.value)}><option value="">Select industry</option>{INDUSTRY_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field>
            </div>
            <div className="business-registration"><Field label="Business Registration Type"><select value={draft.registration} onChange={(event) => update('registration', event.target.value)}><option value="">Select registration type</option>{REGISTRATION_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field></div>
            <p className="business-note"><strong>Note:</strong> Terms &amp; Conditions and Signature added below will be shown on your Invoices</p>
            <div className="business-field"><span>Signature</span><label className="business-signature">{signature ? <img src={signature} alt="Signature preview" /> : <><Plus size={16} /> Add Signature</>}<input aria-label="Upload signature" type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { signaturePreview.read(event.target.files?.[0], setSignature); event.target.value = '' }} /></label>{signature && <button className="business-remove" type="button" onClick={() => { signaturePreview.cancel(); setSignature('') }}>Remove signature</button>}</div>
            <section className="business-details"><div className="business-details-heading"><h2>Add Business Details</h2><p>Add additional business information such as MSME number, Website etc.</p></div><div className="business-details-body" onKeyDown={(event) => { if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { event.preventDefault(); addDetail() } }}>{details.map((item) => <div className="business-detail-row" key={item.id}><span>{item.label}</span><span>=</span><span>{item.value}</span><button type="button" aria-label={`Remove ${item.label}`} onClick={() => setDetails((current) => current.filter((entry) => entry.id !== item.id))}><X size={16} /></button></div>)}<div className="business-detail-row"><input aria-label="Business detail name" placeholder="Website" value={detailLabel} onChange={(event) => setDetailLabel(event.target.value)} /><span>=</span><input aria-label="Business detail value" placeholder="www.website.com" value={detailValue} onChange={(event) => setDetailValue(event.target.value)} /><button className="business-save" type="button" disabled={!detailLabel.trim() || !detailValue.trim()} onClick={addDetail}>Add</button></div></div></section>
          </div>
        </div>
        <section className="business-company"><h2>Company Settings</h2><div className="business-company-actions"><button type="button" onClick={() => goToExport(saved.email)}><Upload size={22} /><span>Data Export to Tally<small>Transfer vouchers, items and parties to Tally</small></span><span className="business-new">New</span></button><button type="button" onClick={() => setDeleteBusinessOpen(true)}><Trash2 size={22} /><span>Delete Business<small>Business will be permanently deleted</small></span></button></div></section>
      </form>
      <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={toggleShortcuts} enabled={!createBusinessOpen && !deleteBusinessOpen && !cancelGuard.open} groups={BUSINESS_SHORTCUT_GROUPS} />
      <UnsavedNavigation dirty={hasUnsaved} onSave={saveDraft} onDiscard={discardDraft} savingDisabled={imagePending || action.pending} />
      {cancelGuard.confirmation}
      {deleteBusinessOpen && <DeleteBusinessDialog preview={preview.preview} onDelete={preview.deleteBusiness} businessName={saved.name} onClose={() => setDeleteBusinessOpen(false)} />}
      {createBusinessOpen && <CreateBusinessDialog {...(preview.businessCreationUnavailableReason ? { unavailableReason: preview.businessCreationUnavailableReason } : {})} preview={preview.preview} onSave={preview.createBusiness} onClose={() => setCreateBusinessOpen(false)} />}
    </section>
  )
}
