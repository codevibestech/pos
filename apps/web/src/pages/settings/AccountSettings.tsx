import { formatINR } from '@pos/domain'
import { useCallback, useRef, useState } from 'react'
import { Crown, Download, Keyboard, MessageCircle } from 'lucide-react'
import { UnsavedNavigation, useUnsavedClose, KeyboardShortcuts, toast, useAppStore } from '@pos/ui'
import { useBusinessSettingsPreview } from './BusinessSettingsPreview'
import { BUSINESS_SHORTCUT_GROUPS } from '../../config/keyboardShortcuts'
import './account-settings.css'

/** Sample subscription payments for UI verification; not real account billing. */
const BILLING_PREVIEW = [
  { date: '24 Nov 2025', plan: 'Enterprise', reference: 'DEMO/25-26/71015', amountPaise: 1000100 },
  { date: '04 Jul 2025', plan: 'Enterprise', reference: 'DEMO/25-26/27194', amountPaise: 1353900 },
] as const

export default function AccountSettings() {
  const currentUser = useAppStore((state) => state.currentUser)
  const preview = useBusinessSettingsPreview()
  const [saved, setSaved] = useState(preview.account ?? { name: currentUser?.name ?? 'My Account', email: currentUser?.email ?? '' })
  const [draft, setDraft] = useState(saved)
  const [referral, setReferral] = useState('')
  const [appliedReferral, setAppliedReferral] = useState('')
  const profileFormRef = useRef<HTMLFormElement>(null)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const toggleShortcuts = useCallback(() => setShortcutsOpen((current) => !current), [])
  const dirty = draft.name !== saved.name || draft.email !== saved.email
  const saveProfile = () => {
    const form = profileFormRef.current
    const nameInput = form?.querySelector<HTMLInputElement>('input[autocomplete="name"]')
    nameInput?.setCustomValidity(draft.name.trim() ? '' : 'Enter your name.')
    if (!form?.reportValidity()) return false
    const value = { name: draft.name.trim(), email: draft.email.trim() }
    setSaved(value); setDraft(value); preview.saveAccount(value)
    toast.success('Profile updated successfully (preview).')
    return true
  }
  const discardProfile = () => { profileFormRef.current?.querySelector<HTMLInputElement>('input[autocomplete="name"]')?.setCustomValidity(''); setDraft(saved) }
  const cancelGuard = useUnsavedClose({ dirty, onClose: () => {}, onSave: saveProfile, onDiscard: discardProfile })
  const unavailable = () => toast.warning('This action will be available in a later update.')

  return <section className="account-settings" aria-labelledby="account-settings-title">
    <header className="account-settings-header"><div><h1 id="account-settings-title">Account Settings</h1><p>Manage Your Account And Subscription</p></div><div className="account-settings-actions"><div className="account-keyboard"><button type="button" aria-label="Keyboard shortcuts" aria-haspopup="dialog" aria-expanded={shortcutsOpen} aria-describedby="account-shortcut-tooltip" onClick={toggleShortcuts}><Keyboard size={21} /></button><span role="tooltip" id="account-shortcut-tooltip">Press Alt to open or close the shortcuts panel</span></div><button type="button" className="account-chat" onClick={unavailable}><MessageCircle size={16} />Chat Support</button><button type="button" disabled={!dirty} onClick={cancelGuard.requestClose}>Cancel</button><button className="account-save" type="submit" form="account-profile-form" disabled={!dirty}>Save Changes</button></div></header>
    <div className="account-settings-scroll">
      <section aria-labelledby="account-general-title"><h2 className="account-section-heading" id="account-general-title">General Information</h2><form ref={profileFormRef} id="account-profile-form" className="account-general-fields" onSubmit={(event) => { event.preventDefault(); saveProfile() }}>
        <label>NAME <span>*</span><input required maxLength={200} autoComplete="name" placeholder="Enter your name" value={draft.name} onChange={(event) => { event.target.setCustomValidity(''); setDraft((current) => ({ ...current, name: event.target.value })) }} /></label>
        <label>MOBILE NUMBER<input type="tel" disabled value={currentUser?.phone ?? ''} placeholder="Mobile number" /></label>
        <label>EMAIL<input type="email" maxLength={254} autoComplete="email" placeholder="Enter your email" value={draft.email} onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))} /></label>
      </form></section>
      <section aria-labelledby="account-referral-title"><h2 className="account-section-heading" id="account-referral-title">Referral code for subscription discount</h2><form className="account-referral" onSubmit={(event) => { event.preventDefault(); if (!referral.trim()) return; setAppliedReferral(referral.trim()); toast.success('Referral code applied for preview. No subscription discount has been changed.') }}><input aria-label="Referral Code" placeholder="Referral Code" value={referral} onChange={(event) => { setReferral(event.target.value); setAppliedReferral('') }} maxLength={100} /><button type="submit" disabled={!referral.trim()}>Apply</button>{appliedReferral && <span role="status">Code {appliedReferral} applied (preview).</span>}</form></section>
      <section aria-labelledby="account-plan-title"><h2 className="account-section-heading" id="account-plan-title">Subscription Plan</h2><div className="account-plan"><div><Crown size={48} fill="currentColor" strokeWidth={1} /><h3>Enterprise Plan</h3><span className="account-plan-preview">Sample plan</span></div><div className="account-plan-expiry"><p>Your Plan ends on:</p><strong>04 Jul 2027</strong><button type="button" onClick={unavailable}>Upgrade Plan</button></div></div></section>
      <section aria-labelledby="account-billing-title"><h2 className="account-section-heading" id="account-billing-title">Billing History <span className="account-billing-preview">Sample data</span></h2><div className="account-billing"><table><caption className="sr-only">Subscription billing history preview</caption><thead><tr><th scope="col">DATE</th><th scope="col">PLAN</th><th scope="col">REFERENCE #</th><th scope="col">PAYMENT STATUS</th><th scope="col">AMOUNT</th><th scope="col"><span className="sr-only">Receipt</span></th></tr></thead><tbody>{BILLING_PREVIEW.map((payment) => <tr key={payment.reference}><td>{payment.date}</td><td>{payment.plan}</td><td>{payment.reference}</td><td>Success</td><td>{formatINR(payment.amountPaise)}</td><td><button type="button" aria-label={`Download receipt ${payment.reference}`} onClick={() => toast.warning('Receipt download is not available for sample billing entries.')}><Download size={17} aria-hidden="true" />Download Receipt</button></td></tr>)}</tbody></table></div></section>
    </div>
    <UnsavedNavigation dirty={dirty} onSave={saveProfile} onDiscard={discardProfile} />
    {cancelGuard.confirmation}
    <KeyboardShortcuts enabled={!cancelGuard.open} open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} onToggle={toggleShortcuts} groups={BUSINESS_SHORTCUT_GROUPS} />
  </section>
}
