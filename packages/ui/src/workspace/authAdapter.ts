import { useMockAuthStore } from '../store/mockAuthStore.ts'
import { useAppStore } from '../store/appStore.ts'
import { DEMO_OTP } from '../hooks/useOtpStep.ts'
import { toast } from '../store/toastStore.ts'

type MaybePromise<T> = T | Promise<T>
/** UI behavior contract, deliberately separate from API authorization types. */
export interface AuthUIAdapter {
  hasAccount: (phone: string) => MaybePromise<boolean>
  verifyPassword: (phone: string, password: string) => MaybePromise<boolean>
  setPassword: (phone: string, password: string) => MaybePromise<void>
  sendOtp: (phone: string) => MaybePromise<void>
  verifyOtp: (phone: string, code: string) => MaybePromise<boolean>
  onAuthenticated: (phone: string) => MaybePromise<void>
  demo?: boolean
}

/** Opt-in existing demo behavior. Apps can replace every callback. */
export function useMockAuthAdapter(): AuthUIAdapter {
  const hasAccount = useMockAuthStore((state) => state.hasAccount)
  const verifyPassword = useMockAuthStore((state) => state.verifyPassword)
  const setPassword = useMockAuthStore((state) => state.setPassword)
  const setCurrentUser = useAppStore((state) => state.setCurrentUser)
  return {
    hasAccount, verifyPassword, setPassword, demo: true,
    sendOtp: () => { toast.success('OTP sent successfully') },
    verifyOtp: (_phone, code) => {
      if (code === DEMO_OTP) return true
      toast.error('That OTP is not correct.')
      return false
    },
    onAuthenticated: (phone) => setCurrentUser({
      id: 'demo-user', name: 'Demo User', email: '', phone: `+91 ${phone}`, role: 'ADMIN',
      permissionState: { permissions: ['CREATE_INVOICES', 'MANAGE_PRODUCTS', 'VIEW_REPORTS'], isLoading: false },
    }),
  }
}
