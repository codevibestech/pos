import { createContext, useContext } from 'react'

export const InvoiceMiscContext = createContext<{
  save: () => Promise<boolean>; dirty: boolean; signaturePending: boolean; signatureError: string | null;
  readSignature: (file: File | undefined) => void; cancelSignature: () => void;
} | null>(null)
export function useInvoiceMiscActions() {
  const value = useContext(InvoiceMiscContext)
  if (!value) throw new Error('Invoice miscellaneous actions are missing.')
  return value
}
