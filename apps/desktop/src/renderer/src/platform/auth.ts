import type { DesktopAuthOperations, DesktopAuthResult } from '../../../authBridge'
import type { AuthSessionSource } from '@pos/ui/auth'
import type { OfflineAccessView } from '@pos/contracts'
import { ApiError } from '@pos/api-client'

type SessionListener = Parameters<NonNullable<AuthSessionSource['observe']>>[0]
const listeners = new Set<SessionListener>()
let offlineView: OfflineAccessView | null = null

function notify(change: Parameters<SessionListener>[0]) {
  listeners.forEach(listener => listener(change))
}

async function unwrap<T>(
  result: Promise<DesktopAuthResult<T>>, business?: 'read' | 'write',
): Promise<T> {
  const response = await result
  if (business && !response.ok && response.status === 401) notify({ signedOut: true, expired: true })
  else if (business === 'write') notify({ background: true })
  if (response.ok) return response.value
  throw new ApiError(response.status ?? 0, response.code ?? 'desktop_request_failed', response.message)
}

export const desktopAuth = {
  config: () => unwrap(window.api.auth.config()),
  restore: async () => { const restored = await unwrap(window.api.auth.restore()); offlineView = restored?.offlineAccess ?? null; return restored },
  offlineStatus: () => unwrap(window.api.auth.offlineStatus()),
  login: input => unwrap(window.api.auth.login(input)),
  register: input => unwrap(window.api.auth.register(input)),
  requestRegistrationOtp: phone => unwrap(window.api.auth.requestRegistrationOtp(phone)),
  requestOtp: phone => unwrap(window.api.auth.requestOtp(phone)),
  verifyOtp: (phone, code) => unwrap(window.api.auth.verifyOtp(phone, code)),
  switchBusiness: businessId => unwrap(window.api.auth.switchBusiness(businessId)),
  businessCatalogs: () => unwrap(window.api.auth.businessCatalogs(), 'read'),
  businessProfile: businessId => unwrap(window.api.auth.businessProfile(businessId), 'read'),
  saveBusinessProfile: (businessId, input) => unwrap(window.api.auth.saveBusinessProfile(businessId, input), 'write'),
  businessCreationDraft: () => unwrap(window.api.auth.businessCreationDraft(), 'read'),
  completeBusinessCreation: input => unwrap(window.api.auth.completeBusinessCreation(input), 'write'),
  partyRequest: (...args) => unwrap(window.api.auth.partyRequest(...args), 'read'),
  inventoryRequest: (...args) => unwrap(window.api.auth.inventoryRequest(...args), 'read'),
  onlineRequest: input => unwrap(window.api.auth.onlineRequest(input), 'read'),
  printFinancial: input => unwrap(window.api.auth.printFinancial(input),'read'),
  financialRequest: input => unwrap(window.api.auth.financialRequest(input), 'read'),
  staffRequest: input => unwrap(window.api.auth.staffRequest(input), 'read'),
  quotationRequest: input => unwrap(window.api.auth.quotationRequest(input), 'read'),
  cashBankRequest: input => unwrap(window.api.auth.cashBankRequest(input), input.operation === 'createEntry' ? 'write' : 'read'),
  onlineStoreRequest: input => unwrap(window.api.auth.onlineStoreRequest(input), 'read'),
  refreshMemberships: () => unwrap(window.api.auth.refreshMemberships(), 'read'),
  logout: () => unwrap(window.api.auth.logout()),
  observe(listener) {
    listeners.add(listener)
    const stopStorage = window.api.storage.observe(() => notify({ background: true }))
    const reconnect = () => notify({ background: true })
    window.addEventListener('online', reconnect)
    const timer = window.setInterval(() => {
      if (!offlineView) return
      void unwrap(window.api.auth.offlineStatus()).then(view => {
        if (JSON.stringify(view) !== JSON.stringify(offlineView)) { offlineView = view; notify({ background: true }) }
      }).catch(() => {})
    }, 30_000)
    return () => { stopStorage(); listeners.delete(listener); window.clearInterval(timer); window.removeEventListener('online', reconnect) }
  },
} satisfies DesktopAuthOperations & AuthSessionSource
