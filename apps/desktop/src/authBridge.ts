import type { AuthConfig, LoginInput, RegisterInput, SessionContextSnapshot } from '@pos/contracts'

export interface DesktopAuthOperations {
  config(): Promise<AuthConfig>
  restore(): Promise<SessionContextSnapshot | null>
  login(input: LoginInput): Promise<void>
  register(input: RegisterInput): Promise<void>
  requestRegistrationOtp(phone: string): Promise<void>
  requestOtp(phone: string): Promise<void>
  verifyOtp(phone: string, code: string): Promise<void>
  logout(): Promise<boolean>
}

export type DesktopAuthResult<T> = { ok: true; value: T } |
  { ok: false; message: string; status?: number }

export type DesktopBridge = { auth: {
  [K in keyof DesktopAuthOperations]: (...args: Parameters<DesktopAuthOperations[K]>) =>
    Promise<DesktopAuthResult<Awaited<ReturnType<DesktopAuthOperations[K]>>>>
} }
