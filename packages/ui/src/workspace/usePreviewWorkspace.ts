import { useRef, useState } from 'react'
import { formatINR, parseScaledDecimal, sumPaise } from '@pos/domain'
import { bankAccountPaymentQrs, bankAccountPreviewDraftSchema, invoiceBankPreviewSchema, invoiceDesignerSettingsSchema, partyCategoryNameSchema, partySettingsPreviewSchema, type InvoiceBankPreview, type InvoiceDesignerSettings, type PartySettingsPreview, type PartyPreviewDraft } from '@pos/contracts'
import type { UserProfile } from '../types.ts'
import { toast } from '../store/toastStore.ts'
import type { WorkspaceUIAdapter } from './WorkspaceContext.ts'
import type { AccountPreview, SettingsPreview, WorkspaceUser, PartyRow } from './types.ts'
import { BILLING_PREVIEW, DEMO_PARTIES, SAMPLE_USERS, SAMPLE_ACTIVITIES, PREVIEW_VOUCHER_LINES } from './previewData.ts'

/** Explicitly opt-in mock adapter. No API calls, native IO or authorization. */
export function usePreviewWorkspace(currentUser: UserProfile | null, options?: { emptyParties?: boolean }): WorkspaceUIAdapter {
  const [account, saveAccount] = useState<AccountPreview | null>(null)
  // The mock has one business per signed-in demo identity; never claim a real business ID.
  const invoiceSettingsScope = `preview-business:${currentUser?.id ?? 'guest'}`
  const [invoiceTemplates, setInvoiceTemplates] = useState<Record<string, InvoiceDesignerSettings>>({})
  const [bankAccounts, setBankAccounts] = useState<Record<string, InvoiceBankPreview[]>>({})
  const [saved, save] = useState<SettingsPreview | null>(null)
  const [users, setUsers] = useState<WorkspaceUser[]>(SAMPLE_USERS)
  const nextId = useRef(0)
  const [storedParties, setParties] = useState<PartyRow[]>(() => options?.emptyParties ? [] : [...DEMO_PARTIES])
  const [deletedPartyIds, setDeletedPartyIds] = useState<ReadonlySet<string>>(() => new Set())
  const parties = storedParties.filter((party) => !deletedPartyIds.has(party.id))
  const partyRow = (id: string, value: PartyPreviewDraft): PartyRow => {
    const balancePaise = parseScaledDecimal(value.openingBalance, 2)
    if (balancePaise === null || balancePaise < 0) throw new Error('Enter a valid opening balance.')
    sumPaise([...parties.filter((party) => party.id !== id).map((party) => party.balancePaise ?? 0), balancePaise])
    return { id, name: value.name, phone: value.phone, category: value.category, type: value.type, direction: balancePaise === 0 ? 'settled' : value.openingDirection, balancePaise, displayBalance: formatINR(balancePaise).replace('₹', '').trim(), details: value }
  }
  const [partyCategories, setPartyCategories] = useState<string[]>(() => options?.emptyParties ? [] : [...new Set(DEMO_PARTIES.map((party) => party.category))])
  const [partySettings, setPartySettings] = useState<PartySettingsPreview>({ milestonesEnabled: false, milestoneTemplate: 'thanks', birthdayEnabled: false, birthdayTemplate: 'smiles', customFields: [] })
  const unavailable = () => toast.warning('This action will be available in a later update.')
  return {
    invoiceSettingsScope, invoiceSettings: invoiceTemplates[invoiceSettingsScope] ?? null,
    invoiceBankAccounts: bankAccounts[invoiceSettingsScope] ?? [], invoicePaymentQrs: bankAccountPaymentQrs(bankAccounts[invoiceSettingsScope] ?? []),
    createInvoiceBankAccount: (id, value) => {
      const parsed = bankAccountPreviewDraftSchema.parse(value)
      const openingBalancePaise = parseScaledDecimal(parsed.openingBalance || '0', 2)
      if (openingBalancePaise === null) throw new Error('Enter an exact opening balance with up to two decimal places.')
      const account = invoiceBankPreviewSchema.parse({ id, name: parsed.name, openingBalancePaise, asOfDate: parsed.asOfDate,
        number: parsed.addBankDetails ? parsed.number : '', holder: parsed.addBankDetails ? parsed.holder : '',
        ifsc: parsed.addBankDetails ? parsed.ifsc : '', bank: parsed.addBankDetails ? parsed.bank : '', branch: parsed.addBankDetails ? parsed.branch : '', upi: parsed.addBankDetails ? parsed.upi : '' })
      setBankAccounts((current) => ({ ...current, [invoiceSettingsScope]: [...(current[invoiceSettingsScope] ?? []).filter((row) => row.id !== id), account] }))
      toast.success('Bank account added for preview. No opening ledger entry was created.')
    },
    saveInvoiceSettings: (value) => {
      const parsed = invoiceDesignerSettingsSchema.parse(value)
      if (parsed.bankAccountId && !bankAccounts[invoiceSettingsScope]?.some((account) => account.id === parsed.bankAccountId)) throw new Error('Select a bank account from this business.')
      if (parsed.paymentQrId && !bankAccountPaymentQrs(bankAccounts[invoiceSettingsScope] ?? []).some((qr) => qr.id === parsed.paymentQrId)) throw new Error('Select a bank account with a UPI ID from this business for Payment QR.')
      setInvoiceTemplates((current) => ({ ...current, [invoiceSettingsScope]: parsed }))
      toast.success('Invoice template saved for this preview session.')
    },
    preview: true, subscription: { name: 'Enterprise Plan', endsOn: '04 Jul 2027' },
    currentUser, account, saved, parties, partyCategories, partySettings,
    savePartyCategory: (previous, input) => {
      const name = partyCategoryNameSchema.parse(input)
      if (partyCategories.some((item) => item !== previous && item.toLowerCase() === name.toLowerCase())) throw new Error('A category with this name already exists.')
      setPartyCategories((current) => previous === null ? [...current, name] : current.map((item) => item === previous ? name : item))
      if (previous !== null) setParties((current) => current.map((party) => party.category === previous ? { ...party, category: name, ...(party.details ? { details: { ...party.details, category: name } } : {}) } : party))
      toast.success('Category saved (preview).')
    },
    deletePartyCategory: (name) => {
      setPartyCategories((current) => current.filter((item) => item !== name))
      setParties((current) => current.map((party) => party.category === name ? { ...party, category: '', ...(party.details ? { details: { ...party.details, category: '' } } : {}) } : party))
      toast.success('Category deleted (preview).')
    },
    savePartySettings: (value) => { setPartySettings(partySettingsPreviewSchema.parse(value)); toast.success('Party settings saved (preview). No messages have been scheduled.') },
    partySummary: { count: String(parties.length), collect: formatINR(sumPaise(parties.filter((party) => party.direction === 'collect').map((party) => party.balancePaise ?? 0))), pay: formatINR(sumPaise(parties.filter((party) => party.direction === 'pay').map((party) => party.balancePaise ?? 0))) },
    users: [{ id: 'demo-admin', name: currentUser?.name ?? 'My Business', phone: currentUser?.phone ?? '—', roleLabel: 'Admin', status: '', admin: true }, ...users],
    activities: SAMPLE_ACTIVITIES, voucherLines: PREVIEW_VOUCHER_LINES, billing: BILLING_PREVIEW,
    saveAccount: (value) => { saveAccount(value); toast.success('Profile updated successfully (preview).') },
    save: (value) => { save(value); toast.success('Profile updated successfully (preview).') },
    createBusiness: () => { toast.success('Business details saved for preview.') },
    createParty: (value) => {
      nextId.current += 1
      const row = partyRow(`preview-party-${nextId.current}`, value)
      setParties((current) => [...current, row])
      toast.success('Party created successfully (preview).')
    },
    updateParty: (id, value) => {
      if (!parties.some((party) => party.id === id)) throw new Error('Party could not be found.')
      const row = partyRow(id, value)
      setParties((current) => current.map((party) => party.id === id ? row : party))
      toast.success('Party updated successfully (preview).')
    },
    deleteParty: (id) => {
      setDeletedPartyIds((current) => new Set([...current, id]))
      toast.success('Party deleted successfully (preview).')
    },
    deleteBusiness: () => {},
    addUser: (value) => {
      nextId.current += 1
      setUsers((current) => [...current, { ...value, id: `preview-user-${nextId.current}`, status: 'Preview', admin: false }])
      toast.success('User added to preview. No invitation has been sent.')
    },
    updateUser: (id, value) => {
      setUsers((current) => current.map((user) => user.id === id ? { ...user, roleLabel: value.roleLabel } : user))
      toast.success('User role updated in preview.')
    },
    deleteUser: (id) => {
      setUsers((current) => current.filter((user) => user.id !== id))
      toast.success('User removed from preview. Business access is unchanged.')
    },
    exportParties: (rows) => {
      const csv = [['Party Name', 'Category', 'Mobile Number', 'Party Type', 'Balance (INR)', 'Balance Direction'],
        ...rows.map((row) => [row.name, row.category, row.phone, row.type, row.displayBalance, row.direction])]
        .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\r\n')
      const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'parties-demo.csv'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 0)
    },
    exportTally: () => {},
    applyReferral: () => toast.success('Referral code applied for preview. No subscription discount has been changed.'),
    support: unavailable, closeFinancialYear: unavailable, upgradePlan: unavailable,
    downloadReceipt: () => toast.warning('Receipt download is not available for sample billing entries.'),
  }
}
