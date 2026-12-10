import { createTransactionPaymentSchema, createTransactionReturnSchema, createTransactionSchema, type CreateTransactionInput, type CreateTransactionPaymentInput, type CreateTransactionReturnInput } from '@pos/contracts'
import { ApiError } from '@pos/api-client'

type InvoiceKind = CreateTransactionInput['kind']
const invoiceKey = (userId: string, businessId: string, kind: InvoiceKind) => key(userId, businessId) + (kind === 'purchase' ? ':purchase' : '')
const key = (userId: string, businessId: string) => 'pos.web.invoice-attempt.v1:' + userId + ':' + businessId

// One explicitly submitted online attempt, never an offline upload queue.
// Persist before sending, so reloading after a lost response can replay the same mutation.
export function readInvoiceAttempt(userId: string, businessId: string, kind: InvoiceKind = 'sale'): CreateTransactionInput | null {
  const raw = localStorage.getItem(invoiceKey(userId, businessId, kind))
  if (!raw) return null
  const parsed = createTransactionSchema.safeParse(JSON.parse(raw))
  if (!parsed.success || parsed.data.kind !== kind) throw new Error('The pending invoice recovery record is invalid. Keep this tab open and contact support before creating another invoice.')
  return parsed.data
}
export function rememberInvoiceAttempt(userId: string, businessId: string, input: CreateTransactionInput) {
  const stored = readInvoiceAttempt(userId, businessId, input.kind)
  if (stored && JSON.stringify(stored) !== JSON.stringify(createTransactionSchema.parse(input))) throw new ApiError(409, 'conflict', 'Resolve the previous invoice save before submitting another invoice. Reopen the invoice editor to recover it.')
  localStorage.setItem(invoiceKey(userId, businessId, input.kind), JSON.stringify(createTransactionSchema.parse(input)))
}
export function clearInvoiceAttempt(userId: string, businessId: string, kind: InvoiceKind = 'sale') {
  localStorage.removeItem(invoiceKey(userId, businessId, kind))
}
export { definitiveWriteRejection as definitiveInvoiceRejection } from '@pos/api-client'

export function readPaymentAttempt(userId: string, businessId: string, invoiceId: string, kind: CreateTransactionPaymentInput['kind'] = 'payment-in'): CreateTransactionPaymentInput | undefined {
  const raw = localStorage.getItem(key(userId, businessId) + ':payment:' + invoiceId)
  if (!raw) return undefined
  const input = createTransactionPaymentSchema.parse(JSON.parse(raw))
  if (input.kind !== kind || input.allocations?.length !== 1 || input.allocations[0]?.transactionId !== invoiceId) throw new Error('Invalid pending invoice payment recovery record.')
  return input
}
export function writePaymentAttempt(userId: string, businessId: string, invoiceId: string, input: CreateTransactionPaymentInput | null) {
  const storageKey = key(userId, businessId) + ':payment:' + invoiceId
  if (input === null) localStorage.removeItem(storageKey)
  else {
    const stored = readPaymentAttempt(userId, businessId, invoiceId, input.kind)
    if (stored && JSON.stringify(stored) !== JSON.stringify(createTransactionPaymentSchema.parse(input))) throw new ApiError(409, 'conflict', 'Recover the pending invoice payment first.')
    localStorage.setItem(storageKey, JSON.stringify(createTransactionPaymentSchema.parse(input)))
  }
}

export function readReturnAttempt(userId: string, businessId: string, invoiceId: string): CreateTransactionReturnInput | undefined {
  const raw = localStorage.getItem(key(userId, businessId) + ':return:' + invoiceId)
  if (!raw) return undefined
  const input = createTransactionReturnSchema.parse(JSON.parse(raw))
  if (input.sourceId !== invoiceId) throw new Error('Pending credit note belongs to another invoice.')
  return input
}
export function writeReturnAttempt(userId: string, businessId: string, invoiceId: string, input: CreateTransactionReturnInput | null) {
  const storageKey = key(userId, businessId) + ':return:' + invoiceId
  if (input === null) localStorage.removeItem(storageKey)
  else {
    const stored = readReturnAttempt(userId, businessId, invoiceId)
    if (stored && JSON.stringify(stored) !== JSON.stringify(createTransactionReturnSchema.parse(input))) throw new ApiError(409, 'conflict', 'Recover the pending credit note first.')
    localStorage.setItem(storageKey, JSON.stringify(createTransactionReturnSchema.parse(input)))
  }
}

export function withInvoiceAttemptLock<T>(userId: string, businessId: string, operation: () => Promise<T>) {
  if (!navigator.locks) throw new Error('This browser requires Web Locks for safe invoice saves.')
  return navigator.locks.request(key(userId, businessId), operation)
}

