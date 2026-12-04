import { IconButton, Button } from "../../components/Button.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { PendingButton } from '../../components/AsyncState.tsx';
import { accountProfileChangesSchema, type AccountProfile, type PatchAccountProfileInput } from '@pos/contracts'
import { uuidv7 } from 'uuidv7'
import { useFormValidation } from '../../hooks/useFormValidation.ts'
import { useUIAction } from '../../hooks/useUIAction.ts'
import { formatINR } from '@pos/domain'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Crown, Download, Keyboard, MessageCircle } from 'lucide-react'
import { UnsavedNavigation } from '../../components/UnsavedNavigation.tsx'
import { useUnsavedClose } from '../../hooks/useUnsavedClose.tsx'
import { KeyboardShortcuts } from '../../components/KeyboardShortcuts.tsx'

import { useWorkspaceUI } from '../useWorkspaceUI.ts'
import { BUSINESS_SHORTCUT_GROUPS } from '../config/keyboardShortcuts.ts'
import './account-settings.css'
import { FormInput } from '../../components/FormControls.tsx'

export default function AccountSettingsView({ integration }: {
  integration?: { profile: AccountProfile; save: (input: PatchAccountProfileInput) => Promise<AccountProfile> }
} = {}) {
  const { currentUser } = useWorkspaceUI()
  const preview = useWorkspaceUI()
  const action = useUIAction()
  const [pendingForm, setPendingForm] = useState<'profile' | 'referral' | null>(null)
  const [profile, setProfile] = useState(integration?.profile)
  const [saved, setSaved] = useState(() => profile ? { name: profile.name ?? '', email: profile.email ?? '' }
    : preview.account ?? { name: currentUser?.name ?? 'My Account', email: currentUser?.email ?? '' })
  const [draft, setDraft] = useState(saved)
  const [referral, setReferral] = useState('')
  const [appliedReferral, setAppliedReferral] = useState('')
  const referralRevision = useMemo(() => ({}), [referral])
  const profileFormRef = useRef<HTMLFormElement>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const toggleShortcuts = useCallback(() => setShortcutsOpen((current) => !current), [])
  const dirty = draft.name !== saved.name || draft.email !== saved.email
  const intent = useMemo(() => ({ mutationId: uuidv7() }), [draft])
  const validation = useFormValidation(accountProfileChangesSchema, {
    ...(draft.name !== saved.name ? { name: draft.name } : {}),
    ...(draft.email !== saved.email ? { email: draft.email.trim() || null } : {}),
  })
  const saveProfile = async () => {
    if (!dirty) return true
    const changes = validation.validate()
    if (!changes) {
      profileFormRef.current?.querySelector<HTMLInputElement>(`[name="${validation.firstError}"]`)?.focus()
      return false
    }
    return action.run(async () => {
      setPendingForm('profile')
      try {
        let next = { name: changes.name ?? saved.name, email: changes.email === undefined ? saved.email : changes.email ?? '' }
        if (integration && profile) {
          const updated = await integration.save({ ...intent, baseVersion: profile.version, changes })
          setProfile(updated)
          next = { name: updated.name ?? '', email: updated.email ?? '' }
        } else if (await preview.saveAccount(next) === false) return false
        setSaved(next)
        setDraft(next)
        validation.reset()
        return true
      } finally { setPendingForm(null) }
    }, intent)
  }
  const discardProfile = () => { setDraft(saved); validation.reset() }
  const cancelGuard = useUnsavedClose({ dirty, onClose: () => {}, onSave: saveProfile, onDiscard: discardProfile, savingDisabled: action.pending })


  return <section className="account-settings" aria-labelledby="account-settings-title">
    <WorkspaceHeader
      className="account-settings-header"
      titleId="account-settings-title"
      title="Account Settings"
      groupHeading
      badge={<p>Manage Your Account And Subscription</p>}
      actionsClassName="account-settings-actions"
      actions={<>
        <div className="account-keyboard"><IconButton type="button" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} aria-describedby="account-shortcut-tooltip" onClick={toggleShortcuts}><Keyboard size={21} /></IconButton><span role="tooltip" id="account-shortcut-tooltip">Press Alt to open or close the shortcuts panel</span></div>
        <Button type="button" className="account-chat" onClick={() => void action.run(preview.support)}><MessageCircle size={16} />Chat Support</Button>
        <Button type="button" disabled={!dirty || action.pending} onClick={cancelGuard.requestClose}>Cancel</Button>
        <PendingButton pending={action.pending && pendingForm === "profile"} className="account-save" type="submit" form="account-profile-form" disabled={!dirty || action.pending}>Save Changes</PendingButton>
      </>}
    />
    <div className="account-settings-scroll">
      <section aria-labelledby="account-general-title"><h2 className="account-section-heading" id="account-general-title">General Information</h2><WorkspaceForm noValidate inert={action.pending} ref={profileFormRef} id="account-profile-form" className="account-general-fields" onSubmit={() => { saveProfile() }}>
        <label><span className="outlined-field-caption">NAME <span>*</span></span><FormInput name="name" maxLength={200} autoComplete="name" placeholder="Enter your name" value={draft.name} aria-invalid={!!validation.errors.name} aria-describedby={validation.errors.name ? "account-name-error" : undefined} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} />{validation.errors.name && <small id="account-name-error" className="text-danger" role="alert">{validation.errors.name}</small>}</label>
        <label><span className="outlined-field-caption">MOBILE NUMBER</span><FormInput type="tel" disabled value={profile?.phone ?? currentUser?.phone ?? ''} placeholder="Mobile number" /></label>
        <label><span className="outlined-field-caption">EMAIL</span><FormInput name="email" type="email" aria-invalid={!!validation.errors.email} aria-describedby={validation.errors.email ? "account-email-error" : undefined} maxLength={254} autoComplete="email" placeholder="Enter your email" value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} />{validation.errors.email && <small id="account-email-error" className="text-danger" role="alert">{validation.errors.email}</small>}</label>
      </WorkspaceForm></section>
      <section aria-labelledby="account-referral-title"><h2 className="account-section-heading" id="account-referral-title">Referral code for subscription discount</h2><WorkspaceForm noValidate={false} inert={action.pending} className="account-referral" onSubmit={() => { if (!referral.trim()) return; void action.run(async () => { setPendingForm('referral'); try { if (await preview.applyReferral(referral.trim()) === false) return false; setAppliedReferral(referral.trim()); return true } finally { setPendingForm(null) } }, referralRevision) }}><FormInput aria-label="Referral Code" placeholder="Referral Code" value={referral} onChange={(event) => { setReferral(event.target.value); setAppliedReferral('') }} maxLength={100} /><PendingButton pending={action.pending && pendingForm === "referral"} type="submit" disabled={!referral.trim() || Boolean(appliedReferral) || action.pending}>Apply</PendingButton>{appliedReferral && <span role="status">Code {appliedReferral} applied{preview.preview ? ' (preview)' : ''}.</span>}</WorkspaceForm></section>
      <section aria-labelledby="account-plan-title"><h2 className="account-section-heading" id="account-plan-title">Subscription Plan</h2><div className="account-plan"><div><Crown size={48} fill="currentColor" strokeWidth={1} /><h3>{preview.subscription.name}</h3>{preview.preview && <span className="account-plan-preview">Sample plan</span>}</div><div className="account-plan-expiry"><p>Your Plan ends on:</p><strong>{preview.subscription.endsOn}</strong><Button type="button" onClick={() => void action.run(preview.upgradePlan)}>Upgrade Plan</Button></div></div></section>
      <section aria-labelledby="account-billing-title"><h2 className="account-section-heading" id="account-billing-title">Billing History {preview.preview && <span className="account-billing-preview">Sample data</span>}</h2><div className="account-billing" role="region" aria-label="Billing history table, scroll horizontally for more columns" tabIndex={0}><WorkspaceTable
        embedded
        caption="Subscription billing history preview"
        header={<tr><th scope="col">DATE</th><th scope="col">PLAN</th><th scope="col">REFERENCE #</th><th scope="col">PAYMENT STATUS</th><th scope="col">AMOUNT</th><th scope="col"><span className="sr-only">Receipt</span></th></tr>}
      >
        {preview.billing.map((payment) => <tr key={payment.reference}><td>{payment.date}</td><td>{payment.plan}</td><td>{payment.reference}</td><td>Success</td><td>{formatINR(payment.amountPaise)}</td><td><Button type="button" aria-label={`Download receipt ${payment.reference}`} onClick={() => void action.run(() => preview.downloadReceipt(payment))}><Download size={17} aria-hidden="true" />Download Receipt</Button></td></tr>)}
      </WorkspaceTable></div></section>
    </div>
    <UnsavedNavigation dirty={dirty} onSave={saveProfile} onDiscard={discardProfile} savingDisabled={action.pending} />
    {cancelGuard.confirmation}
    <KeyboardShortcuts enabled={!cancelGuard.open} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={toggleShortcuts} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
