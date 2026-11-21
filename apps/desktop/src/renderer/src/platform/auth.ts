import type { DesktopAuthOperations, DesktopAuthResult } from '../../../authBridge'
import type { AuthSessionSource } from '@pos/ui/auth'

type SessionListener = Parameters<NonNullable<AuthSessionSource['observe']>>[0]
const listeners = new Set<SessionListener>()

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
  throw Object.assign(new Error(response.message), { status: response.status })
}

export const desktopAuth = {
  config: () => unwrap(window.api.auth.config()),
  restore: () => unwrap(window.api.auth.restore()),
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
  logout: () => unwrap(window.api.auth.logout()),
  observe(listener) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
} satisfies DesktopAuthOperations & AuthSessionSource
