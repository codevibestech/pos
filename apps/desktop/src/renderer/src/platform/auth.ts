import type { DesktopAuthOperations, DesktopAuthResult } from '../../../authBridge'

async function unwrap<T>(result: Promise<DesktopAuthResult<T>>): Promise<T> {
  const response = await result
  if (response.ok) return response.value
  throw Object.assign(new Error(response.message), { status: response.status })
}

export const desktopAuth: DesktopAuthOperations = {
  config: () => unwrap(window.api.auth.config()),
  restore: () => unwrap(window.api.auth.restore()),
  login: input => unwrap(window.api.auth.login(input)),
  register: input => unwrap(window.api.auth.register(input)),
  requestRegistrationOtp: phone => unwrap(window.api.auth.requestRegistrationOtp(phone)),
  requestOtp: phone => unwrap(window.api.auth.requestOtp(phone)),
  verifyOtp: (phone, code) => unwrap(window.api.auth.verifyOtp(phone, code)),
  logout: () => unwrap(window.api.auth.logout()),
}
