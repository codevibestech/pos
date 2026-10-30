import { createContext, useContext, useState } from 'react'
import type { ReactNode } from 'react'

export function emptyBusinessSettings(name: string, phone: string) {
  return {
    draft: { name, phone, email: '', address: '', state: '', pincode: '', city: '', pan: '', gstin: '', gst: 'no', industry: '', registration: '', tds: false, tcs: false },
    types: [] as string[],
    images: { logo: '', signature: '' },
    details: [] as { id: number; label: string; value: string }[],
  }
}
type SettingsPreview = ReturnType<typeof emptyBusinessSettings>
type AccountPreview = { name: string; email: string }
const PreviewContext = createContext<{ account: AccountPreview | null; saveAccount: (value: AccountPreview) => void; saved: SettingsPreview | null; save: (value: SettingsPreview) => void } | null>(null)

/** In-memory UI preview only; retained while moving between app routes. */
export function BusinessSettingsPreviewProvider({ children }: { children: ReactNode }) {
  const [account, saveAccount] = useState<AccountPreview | null>(null)
  const [saved, save] = useState<SettingsPreview | null>(null)
  return <PreviewContext.Provider value={{ saved, save, account, saveAccount }}>{children}</PreviewContext.Provider>
}
export function useBusinessSettingsPreview() {
  const context = useContext(PreviewContext)
  if (!context) throw new Error('Business settings preview provider is missing')
  return context
}
