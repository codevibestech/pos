import type { PartyPreviewDraft } from '@pos/contracts'

export function emptyBusinessSettings(name: string, phone: string) {
  return {
    draft: { name, phone, email: '', address: '', state: '', pincode: '', city: '', pan: '', gstin: '', gst: 'no', industry: '', registration: '', tds: false, tcs: false },
    types: [] as string[],
    images: { logo: '', signature: '' },
    details: [] as { id: number; label: string; value: string }[],
  }
}
export type SettingsPreview = ReturnType<typeof emptyBusinessSettings>
export type AccountPreview = { name: string; email: string }

export type PartyRow = { id: string; name: string; phone: string } & {
  category: string
  type: 'Customer' | 'Supplier'
  direction: 'collect' | 'pay' | 'settled'
  displayBalance: string
  balancePaise?: number
  details?: PartyPreviewDraft
}


export type WorkspaceUser = { id: string; name: string; phone: string; roleLabel: string; status: string; admin: boolean }
export type UserInput = Pick<WorkspaceUser, 'name' | 'phone' | 'roleLabel'>
export type NewBusinessInput = { name: string; businessType: string; industry: string; registration: string }
export type TallyExportInput = { range: string; email: string; caEmail: string; from: string; to: string }
export type ActivityRow = { id: string; at: string; kind: string; label: string; party: string; reference: string; amountPaise: number; userId: string; actorName: string }
export type VoucherLine = { item: string; qtyMilli: number; ratePaise: number; words: string }
export type BillingPayment = { date: string; plan: string; reference: string; amountPaise: number }
export type ActionResult = void | boolean | Promise<void | boolean>
