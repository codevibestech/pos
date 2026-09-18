import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ShieldCheck, Store } from 'lucide-react'
import { OtpFields } from '../components/auth/OtpFields'
import { PasswordField } from '../components/auth/PasswordField'
import { usePhoneField } from '../hooks/usePhoneField'
import { useOtpStep } from '../hooks/useOtpStep'
import { usePasswordSetup } from '../hooks/usePasswordSetup'
import { useMockAuthStore } from '../store/mockAuthStore'
import { useAppStore } from '../store/appStore'
import { toast } from '../store/toastStore'
import { BRAND } from '../config'

type Step = 'phone' | 'otp' | 'password'

const copy: Record<Step, { title: string; subtitle: string; button: string }> = {
  phone: { title: 'Start your free trial', subtitle: 'Bill your first customer in under ten minutes. No card needed.', button: 'Get OTP' },
  otp: { title: 'Verify your number', subtitle: 'Enter the code we sent to confirm it’s you.', button: 'Verify OTP' },
  password: { title: 'Set your password', subtitle: 'Choose a password to secure your account.', button: 'Create account' },
}

export default function CreateAccount() {
  const navigate = useNavigate()
  const setCurrentUser = useAppStore((state) => state.setCurrentUser)
  const hasAccount = useMockAuthStore((state) => state.hasAccount)
  const setAccountPassword = useMockAuthStore((state) => state.setPassword)

  const [step, setStep] = useState<Step>('phone')
  const phoneField = usePhoneField({ active: step === 'phone' })
  const otpStep = useOtpStep({ active: step === 'otp' })
  const passwordSetup = usePasswordSetup()

  const submit = () => {
    if (step === 'phone') {
      if (!phoneField.validate()) return
      if (hasAccount(phoneField.phone)) {
        toast.error('An account with this number already exists. Log in instead.')
        return
      }
      otpStep.sendOtp()
      setStep('otp')
      return
    }

    if (step === 'otp') {
      if (!otpStep.verifyOtp()) return
      setStep('password')
      return
    }

    if (!passwordSetup.validate()) return
    setAccountPassword(phoneField.phone, passwordSetup.password)
    setCurrentUser({
      id: 'demo-user',
      name: 'Demo User',
      email: '',
      phone: `+91 ${phoneField.phone}`,
      role: 'ADMIN',
      permissionState: { permissions: ['CREATE_INVOICES', 'MANAGE_PRODUCTS', 'VIEW_REPORTS'], isLoading: false },
    })
    toast.success('Account created')
    navigate('/app/dashboard')
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg px-4 py-[clamp(0.75rem,3dvh,2.5rem)] text-ink-body">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <Link
          to="/"
          className="mb-3 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-ink-muted transition hover:text-ink"
        >
          <ArrowLeft className="size-4" />
          Back to home
        </Link>

        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="px-6 py-[clamp(1.25rem,3.5dvh,2rem)] sm:px-8">
            <div className="flex items-center justify-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-primary text-white">
                <Store className="size-5" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight text-ink">{BRAND}</span>
            </div>

            <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-ink">{copy[step].title}</h1>
            <p className="mt-1.5 text-sm text-ink-muted">{copy[step].subtitle}</p>

            <form
              onSubmit={(event) => {
                event.preventDefault()
                submit()
              }}
              className="mt-5 space-y-4"
            >
              {step === 'password' ? (
                <>
                  <PasswordField
                    id="create-account-password"
                    label="New password"
                    value={passwordSetup.password}
                    onChange={passwordSetup.setPassword}
                    inputRef={passwordSetup.ref}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                  />
                  <PasswordField
                    id="create-account-confirm"
                    label="Confirm password"
                    value={passwordSetup.confirm}
                    onChange={passwordSetup.setConfirm}
                    autoComplete="new-password"
                    placeholder="Re-enter password"
                  />
                </>
              ) : (
                <OtpFields
                  idPrefix="create-account"
                  phone={phoneField.phone}
                  onPhoneChange={phoneField.setPhone}
                  phoneRef={phoneField.ref}
                  phoneReadOnly={step === 'otp'}
                  otp={otpStep.otp}
                  onOtpChange={otpStep.setOtp}
                  otpRef={otpStep.ref}
                  onEditPhone={() => {
                    otpStep.reset()
                    setStep('phone')
                  }}
                  secondsLeft={otpStep.secondsLeft}
                  onResend={otpStep.sendOtp}
                />
              )}

              <button
                type="submit"
                className="w-full rounded-[10px] bg-primary py-3 text-sm font-semibold text-white shadow-lg shadow-primary/25 transition hover:bg-primary-hover active:bg-primary-active focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {copy[step].button}
              </button>
            </form>
          </div>

          <div className="flex items-center justify-center border-t border-border bg-surface-alt px-6 py-3 text-xs font-medium text-ink-muted">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="size-4 text-primary" />
              100% secure
            </span>
          </div>
        </div>

        <p className="mt-4 text-center text-sm text-ink-muted">
          Already have an account?{' '}
          <Link to="/" className="font-semibold text-primary underline-offset-2 hover:underline">
            Log in
          </Link>
        </p>
      </div>
    </div>
  )
}
