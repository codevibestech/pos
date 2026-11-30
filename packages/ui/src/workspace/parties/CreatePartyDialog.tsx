import { PendingButton } from '../../components/AsyncState.tsx';
import { useEffect, useMemo, useRef, useState } from 'react'
import { AtSign, CreditCard, ExternalLink, Info, Landmark, Pencil, PhoneCall, Plus, Server, Trash2, UserRoundPlus } from 'lucide-react'
import { isPhoneInputEdit, partyDraftSchemaForDate, type PartyPreviewDraft } from '@pos/contracts'
import { parseScaledDecimal } from '@pos/domain'
import { Modal } from '../../components/Modal.tsx'
import { UnsavedDraftScope } from '../../components/UnsavedDraftScope.tsx'
import { useFormValidation } from '../../hooks/useFormValidation.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { CategoryDialog, PartyCategorySelect } from './PartyCategorySelect.tsx'
import { PartySettingsDialog } from './PartySettingsDialog.tsx'
import type { ActionResult, PartyRow } from '../types.ts'
import { PartyAddressFields, PartyField, PartyInput } from './PartyFields.tsx'
import { ShippingAddressDialog } from './ShippingAddressDialog.tsx'
import './party-dialog.css'

const SECTIONS = [
  { id: 'basic', label: 'Basic Details', icon: UserRoundPlus },
  { id: 'address', label: 'Address', icon: AtSign },
  { id: 'credit', label: 'Credit Settings', icon: CreditCard },
  { id: 'contact', label: 'Contact Person Details', icon: PhoneCall },
  { id: 'bank', label: 'Party Bank Account', icon: Landmark },
  { id: 'custom', label: 'Custom Fields', icon: Server },
] as const
type Section = typeof SECTIONS[number]['id']
type TextField = Exclude<keyof PartyPreviewDraft, 'type' | 'openingDirection' | 'billing' | 'shipping' | 'customValues'>
const emptyDraft = (): PartyPreviewDraft => ({
  type: 'Customer', category: '', name: '', phone: '', gstin: '', pan: '', email: '', openingBalance: '0', openingDirection: 'collect',
  billing: { address: '', pincode: '', state: '', city: '' }, shipping: [], creditPeriod: '30', creditUnit: 'days', creditLimit: '0', customValues: {},
  contactName: '', dateOfBirth: '', bankNumber: '', bankConfirm: '', ifsc: '', accountHolder: '', bankName: '', branchName: '', upi: '',
})
const sectionFor = (key: string): Section => key.startsWith('customValues') ? 'custom' : key.startsWith('billing') || key.startsWith('shipping') ? 'address' : key.startsWith('credit') ? 'credit' : ['contactName', 'dateOfBirth'].includes(key) ? 'contact' : ['bankNumber','bankConfirm','ifsc','accountHolder','bankName','branchName','upi'].includes(key) ? 'bank' : 'basic'

export default function CreatePartyDialog({ onClose, onSave, initial, initialSection = 'basic' }: { onClose: () => void; onSave: (draft: PartyPreviewDraft) => ActionResult; initial?: PartyRow; initialSection?: Section }) {
  const { partySettings, partyIntegration: live } = useWorkspaceUI()
  // Embedded invoice creation must not fetch definitions until this dialog opens.
  useEffect(() => { live?.loadDefinitions() }, [live?.scope])
  const [categoryEditor, setCategoryEditor] = useState<{initial: string | null} | null>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [draft, setDraft] = useState<PartyPreviewDraft>(() => initial?.details ?? (initial ? {
    ...emptyDraft(), name: initial.name, phone: initial.phone, category: initial.category, type: initial.type,
    openingBalance: initial.displayBalance.replaceAll(',', '').trim(), openingDirection: initial.direction === 'pay' ? 'pay' : 'collect',
  } : {...emptyDraft(), ...(live ? {creditLimit: ''} : {})}))
  const [operationId, setOperationId] = useState(() => crypto.randomUUID())
  const [attempted, setAttempted] = useState(false)
  const [failure, setFailure] = useState('')
  const [baseline, setBaseline] = useState(() => JSON.stringify(draft))
  const [closing, setClosing] = useState(false)
  useEffect(() => { if (closing) onClose() }, [closing, onClose])
  const [section, setSection] = useState<Section>(initialSection)
  const [shippingIndex, setShippingIndex] = useState<number | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const action = useUIAction()
  const change = <K extends keyof PartyPreviewDraft>(key: K, value: PartyPreviewDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }))
  }
  const date = new Date()
  const today = new Intl.DateTimeFormat('en-CA', {timeZone: live ? 'Asia/Kolkata' : undefined, year:'numeric',month:'2-digit',day:'2-digit'}).format(date)
  const schema = useMemo(() => partyDraftSchemaForDate(today), [today])
  const fieldsKey = JSON.stringify(partySettings.customFields)
  const value = useMemo(() => ({...draft,customValues:{...(live ? draft.customValues : {}),...Object.fromEntries(partySettings.customFields.map((field) => [field.id,draft.customValues[field.id] ?? '']))}}), [draft,fieldsKey,!!live])
  const extraErrors: Record<string,string> = {}
  const openingLocked = Boolean(live && (initial?.archived || initial?.details?.openingAsOfDate))
  const hasOpening = (parseScaledDecimal(draft.openingBalance, 2) ?? 0) > 0
  if (live && !openingLocked && hasOpening && !draft.openingAsOfDate) {
    extraErrors.openingAsOfDate = 'Enter the opening balance date.'
  }
  for (const key of ['openingBalance','creditLimit'] as const) {
    if (live && key === 'creditLimit' && draft[key] === '') continue
    const amount = parseScaledDecimal(draft[key], 2)
    if (amount === null || amount < 0) extraErrors[key] = 'Enter a valid non-negative amount within the supported range.'
  }
  const validation = useFormValidation(schema,value,{extraErrors})
  const errors = validation.errors
  const save = async () => {
    const parsed = validation.validate()
    if (!parsed) {
      const first = validation.firstError ?? 'name'
      setSection(sectionFor(first))
      requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${first}"]`)?.focus())
      return false
    }
    if (live) setAttempted(true)
    const saved = await action.run(async () => {
      try { setFailure(''); return await (live ? live.save(parsed, initial, operationId) : onSave(parsed)) }
      catch (error) { setFailure(error instanceof Error ? error.message : 'Save could not be confirmed. Retry the unchanged form.'); throw error }
    }, value)
    if (saved) setBaseline(JSON.stringify(draft))
    return saved
  }
  const dirty = !closing && JSON.stringify(draft) !== baseline
  const guard = useUnsavedClose({ dirty, onClose: () => setClosing(true), onSave: save, savingDisabled: action.pending })
  const requestClose = () => { if (!action.pending && !closing) guard.requestClose() }
  const [pendingSubmit, setPendingSubmit] = useState<"save" | "new" | null>(null)
  const submit = async (another: boolean) => {
    if (action.pending) return
    setPendingSubmit(another ? "new" : "save")
    if (!await save()) return
    if (!another) { setClosing(true); return }
    const fresh = {...emptyDraft(), ...(live ? {creditLimit: ''} : {})}; setDraft(fresh); setBaseline(JSON.stringify(fresh)); setOperationId(crypto.randomUUID()); setAttempted(false); validation.reset(); setSection('basic')
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>('[name="name"]')?.focus())
  }
  const input = (key: TextField, label: string, placeholder: string, extra: { required?: boolean; disabled?: boolean; type?: string; maxLength?: number | undefined; max?: string; autoComplete?: string; inputMode?: 'numeric' | 'decimal' | 'tel' | 'email' } = {}) => {
    const update = (event: { currentTarget: HTMLInputElement }) => {
      const value = event.currentTarget.value
      if (key !== 'phone' || isPhoneInputEdit(value)) change(key, value)
    }
    return <PartyInput label={label} name={key} value={String(draft[key] ?? '')} onChange={update} onInput={extra.type === 'date' ? update : undefined} placeholder={placeholder} maxLength={200} error={errors[key]} {...extra} />
  }

  return <UnsavedDraftScope dirty={dirty} onSave={save} onDiscard={() => setBaseline(JSON.stringify(draft))} savingDisabled={action.pending}><Modal title={initial ? 'Edit Party' : 'Create New Party'} className="party-create-dialog" onClose={requestClose}>
    <form ref={formRef} className="party-create-form" inert={action.pending || closing} noValidate onSubmit={(event) => { event.preventDefault(); void submit(false) }}>
      <div className="party-dialog-layout">
        <nav className="party-section-nav" aria-label="Party details sections">
          {SECTIONS.map(({ id, label, icon: Icon }, index) => <div key={id}>{index === 2 && <h3>Advance Details</h3>}<button type="button" aria-current={section === id ? 'step' : undefined} onClick={() => setSection(id)}><Icon size={20} /><span>{label}{id === 'basic' && <em>*</em>}</span>{Object.keys(errors).some((key) => sectionFor(key) === id) && <span className="party-section-error" aria-label="Contains errors">!</span>}</button></div>)}
        </nav>
        <div className="party-section-content">{live && attempted && <p role="status">Retry uses the same save request. Close and reopen to start another edit.</p>}{failure && <p role="alert">{failure}</p>}<fieldset disabled={!!live && attempted} style={{border:0,padding:0,margin:0,minWidth:0}}>
          {section === 'basic' && <>
            <section className="party-form-card party-form-grid" aria-label="Basic details">
              <PartyField label="Party Type" required><div className="party-type-options" role="radiogroup" aria-label="Party Type">{(['Customer','Supplier'] as const).map((type) => <label key={type}>{type}<input type="radio" name="type" value={type} checked={draft.type === type} onChange={() => change('type', type)} /></label>)}</div></PartyField>
              <PartyCategorySelect onEditCategory={(initial) => setCategoryEditor({initial})} value={draft.category} onChange={(value) => change('category',value)} />              {input('name','Party Name','Enter Name',{required:true})}
              {input('phone','Mobile Number','Enter Mobile Number',{type:'tel',autoComplete:'tel',maxLength:undefined})}
              {input('gstin','GSTIN','Ex: 29ABCDE1234F1Z5',{maxLength:15})}
              {input('pan','PAN Number','Enter PAN Number',{maxLength:undefined})}
              <p className="party-form-note party-form-wide">GSTIN lookup is not available. Enter details manually.</p>
            </section>
            <section className="party-form-card party-form-grid" aria-label="Email and opening balance">
              {input('email','Email','Enter Email',{type:'email',maxLength:254})}
              <PartyField label="Opening Balance" error={errors.openingBalance}><div className="party-input-group"><span>₹</span><input disabled={openingLocked} aria-invalid={Boolean(errors.openingBalance)} aria-label="Opening Balance" name="openingBalance" inputMode="decimal" maxLength={20} value={draft.openingBalance} onChange={(event) => change('openingBalance',event.target.value)} /><select disabled={openingLocked} aria-label="Opening balance direction" value={draft.openingDirection} onChange={(event) => change('openingDirection',event.target.value as 'collect' | 'pay')}><option value="collect">To Collect</option><option value="pay">To Pay</option></select></div>{live && <small>{openingLocked ? 'Saved opening entries are read-only.' : initial ? 'An opening balance can be added once, before accounting activity.' : 'Optional. A non-zero balance requires an As of Date.'}</small>}</PartyField>
              {live && (hasOpening || Boolean(draft.openingAsOfDate)) && input('openingAsOfDate', 'As of Date', '', { type: 'date', disabled: openingLocked, required: hasOpening && !openingLocked })}
            </section>
          </>}
          {section === 'address' && <>
            <section className="party-form-card party-form-grid" aria-label="Billing address"><PartyAddressFields value={draft.billing} onChange={(value) => change('billing',value)} errors={errors} /></section>
            <section className="party-form-card party-shipping-list" aria-label="Shipping addresses">
              {draft.shipping.map((address,index) => <div className="party-shipping-entry" key={address.id ?? index}><div><strong>{address.name}</strong><p>{address.address}</p>{live && <label><input type="radio" name="defaultShipping" checked={!!address.isDefault} onChange={() => change('shipping',draft.shipping.map((item,i) => ({...item,isDefault:i === index})))} />Default shipping address</label>}<p>{[address.city,address.state,address.pincode].filter(Boolean).join(', ')}</p></div><button type="button" aria-label={`Edit shipping address ${index+1}`} onClick={() => setShippingIndex(index)}><Pencil size={17} /></button><button type="button" aria-label={`Remove shipping address ${index+1}`} onClick={() => change('shipping',draft.shipping.filter((_,i) => i !== index).map((item,i,all) => ({...item,isDefault:all.some(entry=>entry.isDefault) ? !!item.isDefault : i===0})))}><Trash2 size={17} /></button></div>)}
              <button type="button" className="party-add-shipping" disabled={draft.shipping.length >= 20} onClick={() => setShippingIndex(-1)}><Plus size={16} />Add New Shipping Address</button>
            </section>
          </>}
          {section === 'credit' && <section className="party-form-card party-form-grid" aria-label="Credit settings">
            <PartyField label="Credit Period" error={errors.creditPeriod}><div className="party-input-group"><input aria-invalid={Boolean(errors.creditPeriod)} aria-label="Credit Period" name="creditPeriod" inputMode="numeric" maxLength={4} value={draft.creditPeriod} onChange={(event) => change('creditPeriod',event.target.value)} /><select aria-label="Credit period unit" value={draft.creditUnit} onChange={(event) => change('creditUnit',event.target.value as PartyPreviewDraft['creditUnit'])}><option value="days">Days</option><option value="weeks">Weeks</option><option value="months" disabled={!!live}>Months{live ? ' (pending clarification)' : ''}</option></select></div></PartyField>
            <PartyField label="Credit Limit" error={errors.creditLimit}><div className="party-input-group"><span>₹</span><input aria-invalid={Boolean(errors.creditLimit)} aria-label="Credit Limit" name="creditLimit" inputMode="decimal" maxLength={20} value={draft.creditLimit} onChange={(event) => change('creditLimit',event.target.value)} /></div></PartyField>
          </section>}
          {section === 'contact' && <section className="party-form-card party-form-grid" aria-label="Contact person details">{input('contactName','Contact Person Name','Ex: Ankit Mishra')}{input('dateOfBirth','Date of Birth','',{type:'date',maxLength:10,max:today})}</section>}
          {section === 'bank' && <section className="party-form-card party-form-grid" aria-label="Party bank account">
            {input('bankNumber','Bank Account Number','Ex: 123456789',{maxLength:34,required:true})}{input('bankConfirm','Re-Enter Bank Account Number','Ex: 123456789',{maxLength:34,required:true})}
            {input('ifsc','IFSC Code','Ex: ICIC0001234',{maxLength:11})}{input('accountHolder',"Account Holder's Name",'Ex: Babu Lal')}
            {input('bankName','Bank Name','Ex: ICICI Bank')}{input('branchName','Branch Name','Ex: Mumbai')}{input('upi','UPI ID','Ex: babulal@upi')}
          </section>}
          {section === 'custom' && <section className="party-form-card">{partySettings.customFields.length > 0 && <div className="party-form-grid party-custom-values">{partySettings.customFields.map((field) => <PartyInput key={field.id} name={`customValues.${field.id}`} label={field.name} value={draft.customValues[field.id] ?? ''} maxLength={2000} onChange={(event) => change('customValues',{...draft.customValues,[field.id]:event.target.value})} />)}</div>}<p className="party-custom-note"><Info size={17} />To add/manage party custom fields go to <button type="button" onClick={() => setSettingsOpen(true)}>Party Settings<ExternalLink size={15} /></button></p></section>}
        </fieldset></div>
      </div>
      <footer className="party-dialog-footer"><button type="button" onClick={requestClose}>Cancel</button><div>{!initial && <PendingButton type="button" pending={action.pending && pendingSubmit === "new"} disabled={!draft.name.trim() || action.pending || closing} onClick={() => void submit(true)}>Save &amp; New</PendingButton>}<PendingButton pending={action.pending && pendingSubmit === 'save'} type="submit" className="party-dialog-save" disabled={!draft.name.trim() || action.pending || closing}>Save</PendingButton></div></footer>
    </form>
  </Modal>
  {shippingIndex !== null && <ShippingAddressDialog billing={draft.billing} initial={shippingIndex >= 0 ? draft.shipping[shippingIndex] : undefined} onClose={() => setShippingIndex(null)} onSave={(value) => { change('shipping',shippingIndex < 0 ? [...draft.shipping,{...value,...(live ? {id:crypto.randomUUID(),isDefault:draft.shipping.length===0} : {})}] : draft.shipping.map((address,index) => index === shippingIndex ? {...value,...(live ? {id:address.id,isDefault:address.isDefault} : {})} : address)) }} />}
  {categoryEditor && <CategoryDialog initial={categoryEditor.initial} onClose={() => { setCategoryEditor(null); requestAnimationFrame(() => formRef.current?.querySelector<HTMLInputElement>('.party-category-select input')?.focus()) }} onSaved={(name) => { if (categoryEditor.initial === null || draft.category === categoryEditor.initial) change('category',name) }} onDeleted={() => { if (draft.category === categoryEditor.initial) change('category','') }} />}
  {settingsOpen && <PartySettingsDialog initialSection="custom" onClose={() => setSettingsOpen(false)} />}
  {guard.confirmation}
  </UnsavedDraftScope>
}
