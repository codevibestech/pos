import { createContext } from 'react'
import type { PartyIntegration } from './parties/PartyIntegration.ts'
import type { PartyDefinition, PartyPreviewDraft, PartySettingsPreview, InvoiceDesignerSettings, BankAccountPreviewDraft, InvoiceBankPreview, PaymentQrPreview } from '@pos/contracts'
import type { PartyFinancials } from './parties/partyFinancials.ts'
import type { UserProfile } from '../types.ts'
import type { AccountPreview, SettingsPreview, PartyRow, WorkspaceUser, UserInput, NewBusinessInput, TallyExportInput, ActivityRow, VoucherLine, BillingPayment, ActionResult } from './types.ts'

/** App-owned data and effects. UI drafts/filter state stay inside the views. */
export interface WorkspaceUIAdapter {
  partyIntegration?: PartyIntegration
  partyFinancials?: PartyFinancials
  partyReportCategories?: {
    options: readonly PartyDefinition[]
    pending: boolean
    error: boolean
    retry: () => void
  }
  preview: boolean
  invoiceSettingsScope: string
  invoiceSettings: InvoiceDesignerSettings | null
  saveInvoiceSettings: (value: InvoiceDesignerSettings) => ActionResult
  invoiceBankAccounts: readonly InvoiceBankPreview[]
  invoicePaymentQrs: readonly PaymentQrPreview[]
  createInvoiceBankAccount: (id: string, value: BankAccountPreviewDraft) => ActionResult
  subscription: { name: string; endsOn: string }
  currentUser: UserProfile | null
  account: AccountPreview | null
  saved: SettingsPreview | null
  parties: readonly PartyRow[]
  partyCategories: readonly string[]
  partySettings: PartySettingsPreview
  savePartyCategory: (previous: string | null, name: string) => ActionResult
  deletePartyCategory: (name: string) => ActionResult
  savePartySettings: (value: PartySettingsPreview) => ActionResult
  partySummary: { count: string; collect: string; pay: string }
  users: readonly WorkspaceUser[]
  activities: readonly ActivityRow[]
  voucherLines: Readonly<Record<string, VoucherLine>>
  billing: readonly BillingPayment[]
  saveAccount: (value: AccountPreview) => ActionResult
  save: (value: SettingsPreview) => ActionResult
  businessCreationDraft?: NewBusinessInput
  getBusinessCreationDraft?: () => NewBusinessInput | undefined | Promise<NewBusinessInput | undefined>
  businessCreationUnavailableReason?: string
  createBusiness: (value: NewBusinessInput) => ActionResult
  createParty: (value: PartyPreviewDraft) => ActionResult
  updateParty: (id: string, value: PartyPreviewDraft) => ActionResult
  deleteParty: (id: string) => ActionResult
  deleteBusiness: () => ActionResult
  addUser: (value: UserInput) => ActionResult
  updateUser: (id: string, value: UserInput) => ActionResult
  deleteUser: (id: string) => ActionResult
  exportParties: (rows: readonly PartyRow[]) => ActionResult
  exportTally: (value: TallyExportInput) => ActionResult
  applyReferral: (code: string) => ActionResult
  support: () => ActionResult
  closeFinancialYear: () => ActionResult
  upgradePlan: () => ActionResult
  downloadReceipt: (payment: BillingPayment) => ActionResult
}

export const WorkspaceContext = createContext<WorkspaceUIAdapter | null>(null)

