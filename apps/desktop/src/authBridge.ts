import type { FinancialPrintRequest, ConflictRequest, ConflictResult, AuthConfig, BusinessCatalogs, BusinessCreationDraft, BusinessProfileResponse, LoginInput, PatchBusinessInput, RegisterInput, SessionContextSnapshot, LocalStorageRequest, LocalStorageResult, OfflineAccessView, OnlineWorkspaceRequest, FinancialWorkspaceRequest, StaffWorkspaceRequest, QuotationWorkspaceRequest, CashBankWorkspaceRequest, DesktopOnlineStoreRequest } from '@pos/contracts'
import type { InventoryWorkspaceTransport, PartyWorkspaceOperation, PartyWorkspaceScope } from '@pos/api-client'

export interface DesktopAuthOperations {
  config(): Promise<AuthConfig>
  restore(): Promise<SessionContextSnapshot | null>
  offlineStatus(): Promise<OfflineAccessView | null>
  login(input: LoginInput): Promise<void>
  register(input: RegisterInput): Promise<void>
  requestRegistrationOtp(phone: string): Promise<void>
  requestOtp(phone: string): Promise<void>
  verifyOtp(phone: string, code: string): Promise<void>
  switchBusiness(businessId: string): Promise<void>
  businessCatalogs(): Promise<BusinessCatalogs>
  businessProfile(businessId: string): Promise<BusinessProfileResponse>
  saveBusinessProfile(businessId: string, input: PatchBusinessInput): Promise<BusinessProfileResponse>
  businessCreationDraft(): Promise<BusinessCreationDraft | null>
  completeBusinessCreation(input: BusinessCreationDraft): Promise<void>
  partyRequest(scope: PartyWorkspaceScope, operation: PartyWorkspaceOperation, args: unknown[]): Promise<unknown>
  inventoryRequest: InventoryWorkspaceTransport
  onlineRequest(input: OnlineWorkspaceRequest): Promise<unknown>
  printFinancial(input:FinancialPrintRequest):Promise<{cancelled:boolean}>
  financialRequest(input: FinancialWorkspaceRequest): Promise<unknown>
  staffRequest(input: StaffWorkspaceRequest): Promise<unknown>
  quotationRequest(input: QuotationWorkspaceRequest): Promise<unknown>
  cashBankRequest(input: CashBankWorkspaceRequest): Promise<unknown>
  onlineStoreRequest(input: DesktopOnlineStoreRequest): Promise<unknown>
  refreshMemberships(): Promise<void>
  logout(): Promise<boolean>
}

export type DesktopAuthResult<T> = { ok: true; value: T } |
  { ok: false; message: string; status?: number; code?: string }

export type DesktopBridge = { storage: {
  request(input: LocalStorageRequest): Promise<LocalStorageResult>
  conflict(input:ConflictRequest):Promise<ConflictResult>
  observe(listener: (scope: LocalStorageRequest['scope']) => void): () => void
}; auth: {
  [K in keyof DesktopAuthOperations]: (...args: Parameters<DesktopAuthOperations[K]>) =>
    Promise<DesktopAuthResult<Awaited<ReturnType<DesktopAuthOperations[K]>>>>
} }
