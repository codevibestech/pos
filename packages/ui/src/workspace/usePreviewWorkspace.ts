import { useRef, useState } from 'react'
import type { UserProfile } from '../types.ts'
import { toast } from '../store/toastStore.ts'
import type { WorkspaceUIAdapter } from './WorkspaceContext.ts'
import type { AccountPreview, SettingsPreview, WorkspaceUser } from './types.ts'
import { BILLING_PREVIEW, DEMO_PARTIES, SAMPLE_USERS, SAMPLE_ACTIVITIES, PREVIEW_VOUCHER_LINES } from './previewData.ts'

/** Explicitly opt-in mock adapter. No API calls, native IO or authorization. */
export function usePreviewWorkspace(currentUser: UserProfile | null): WorkspaceUIAdapter {
  const [account, saveAccount] = useState<AccountPreview | null>(null)
  const [saved, save] = useState<SettingsPreview | null>(null)
  const [users, setUsers] = useState<WorkspaceUser[]>(SAMPLE_USERS)
  const nextId = useRef(0)
  const unavailable = () => toast.warning('This action will be available in a later update.')
  return {
    preview: true, subscription: { name: 'Enterprise Plan', endsOn: '04 Jul 2027' },
    currentUser, account, saved, parties: DEMO_PARTIES,
    partySummary: { count: '8', collect: '₹ 32,787', pay: '₹ 8,956' },
    users: [{ id: 'demo-admin', name: currentUser?.name ?? 'My Business', phone: currentUser?.phone ?? '—', roleLabel: 'Admin', status: '', admin: true }, ...users],
    activities: SAMPLE_ACTIVITIES, voucherLines: PREVIEW_VOUCHER_LINES, billing: BILLING_PREVIEW,
    saveAccount: (value) => { saveAccount(value); toast.success('Profile updated successfully (preview).') },
    save: (value) => { save(value); toast.success('Profile updated successfully (preview).') },
    createBusiness: () => { toast.success('Business details saved for preview.') },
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
