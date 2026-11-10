import type { ReactNode } from 'react'
import { CreditCard, FileText, Landmark, SlidersHorizontal, BriefcaseBusiness, Plus } from 'lucide-react'
import { formatINR, parseScaledDecimal } from '@pos/domain'
import { GST_STATES } from '@pos/contracts'
import type { PartyRow } from '../types.ts'
import { useWorkspaceUI } from '../useWorkspaceUI.ts'

const money = (value?: string) => value === undefined ? '—' : formatINR(parseScaledDecimal(value, 2) ?? 0)
const address = (value?: { address: string; city: string; state: string; pincode: string }) => value ? [value.address, value.city, value.state, value.pincode].filter(Boolean).join(', ') || '—' : '—'
function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="party-profile-card"><h2>{icon}{title}</h2>{children}</section>
}
function Details({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return <dl className="party-profile-values">{items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl>
}

export function PartyProfile({ party, onEdit }: { party: PartyRow; onEdit: (section: 'address' | 'bank') => void }) {
  const draft = party.details
  const { partySettings, partyIntegration: live } = useWorkspaceUI()
  const displayAddress = (value: Parameters<typeof address>[0]) => address(live && value ? {...value,state:GST_STATES.find(row=>String(row.code)===value.state)?.label ?? value.state} : value)
  const bank = draft && [draft.bankNumber, draft.upi].some(Boolean)
  return <div className="party-profile-columns">
    <div>
      <Card title="General Details" icon={<FileText size={16} />}><Details items={[
        ['Party Name', party.name], ['Party Type', party.type], ['Mobile Number', party.phone], ['Party Category', party.category], ['Email', draft?.email],
        ['Opening Balance', <>{money(draft?.openingBalance)}{draft && (parseScaledDecimal(draft.openingBalance, 2) ?? 0) > 0 ? ` · ${draft.openingDirection === 'collect' ? 'To Collect' : 'To Pay'}` : ''}</>],
        ...(draft?.openingAsOfDate ? [['Opening Balance As of Date', draft.openingAsOfDate] as const] : []),
      ]} /></Card>
      <Card title="Credit Details" icon={<CreditCard size={16} />}><Details items={[
        ['Credit Period', draft ? `${draft.creditPeriod} ${draft.creditUnit === 'days' ? 'Days' : draft.creditUnit === 'weeks' ? 'Weeks' : 'Months'}` : '—'], ['Credit Limit', live && draft?.creditLimit === '' ? 'Not set' : money(draft?.creditLimit)],
      ]} /></Card>
      {live && !live.canWrite ? <p>Bank details are visible to the business owner only.</p> : bank ? <Card title="Party Bank Details" icon={<Landmark size={16} />}><Details items={[
        ['Account Number', draft.bankNumber ? `•••• ${draft.bankNumber.slice(-4)}` : '—'], ["Account Holder's Name", draft.accountHolder], ['IFSC Code', draft.ifsc], ['Bank Name', draft.bankName], ['Branch Name', draft.branchName], ['UPI ID', draft.upi],
      ]} /><button type="button" className="party-profile-link" disabled={!!live && !live.canWrite} onClick={() => onEdit('bank')}>Edit Bank Details</button></Card> : <button type="button" className="party-bank-prompt" onClick={() => onEdit('bank')}><span><small><Landmark size={16} />Party Bank Details</small>Add bank information to manage transactions with this party.</span><Plus size={22} /></button>}
      {draft && (draft.contactName || draft.dateOfBirth) && <Card title="Contact Person Details" icon={<FileText size={16} />}><Details items={[["Contact Person Name", draft.contactName], ['Date of Birth', draft.dateOfBirth]]} /></Card>}
    </div>
    <div>
      <Card title="Business Details" icon={<BriefcaseBusiness size={16} />}><Details items={[
        ['GSTIN', draft?.gstin], ['PAN Number', draft?.pan], ['Billing Address', displayAddress(draft?.billing)],
        ['Shipping Address', draft?.shipping.length ? draft.shipping.map((item, index) => <p key={index}><strong>{item.name}</strong><br />{displayAddress(item)}{item.isDefault ? ' · Default' : ''}</p>) : '—'],
      ]} /><button type="button" className="party-profile-link" onClick={() => onEdit('address')}>Manage Shipping Addresses</button></Card>
      <Card title="Custom Fields" icon={<SlidersHorizontal size={16} />}>{partySettings.customFields.length ? <Details items={partySettings.customFields.map((field) => [field.name, draft?.customValues[field.id]])} /> : <p className="party-profile-muted">No custom fields added.</p>}</Card>
    </div>
  </div>
}
