import { createTransactionPaymentSchema, createTransactionReturnSchema, createTransactionSchema, type CreateTransactionInput, type CreateTransactionPaymentInput, type CreateTransactionReturnInput } from '@pos/contracts'
import { ApiError } from '@pos/api-client'

const key = (userId: string, businessId: string) => 'pos.web.invoice-attempt.v1:' + userId + ':' + businessId

// One explicitly submitted online attempt, never an offline upload queue.
// Persist before sending, so reloading after a lost response can replay the same mutation.
export function readInvoiceAttempt(userId: string, businessId: string): CreateTransactionInput | null {
  const raw = localStorage.getItem(key(userId, businessId))
  if (!raw) return null
  const parsed = createTransactionSchema.safeParse(JSON.parse(raw))
  if (!parsed.success || parsed.data.kind !== 'sale') throw new Error('The pending invoice recovery record is invalid. Keep this tab open and contact support before creating another invoice.')
  return parsed.data
}
export function rememberInvoiceAttempt(userId: string, businessId: string, input: CreateTransactionInput) {
  const stored = readInvoiceAttempt(userId, businessId)
  if (stored && JSON.stringify(stored) !== JSON.stringify(createTransactionSchema.parse(input))) throw new ApiError(409, 'conflict', 'Resolve the previous invoice save before submitting another invoice. Reopen Create Sales Invoice to recover it.')
  localStorage.setItem(key(userId, businessId), JSON.stringify(createTransactionSchema.parse(input)))
}
export function clearInvoiceAttempt(userId: string, businessId: string) {
  localStorage.removeItem(key(userId, businessId))
}
export function definitiveInvoiceRejection(failure: unknown) {
  return !!failure && typeof failure === 'object' && 'status' in failure && typeof failure.status === 'number' && failure.status >= 400 && failure.status < 500 && ![408, 429].includes(failure.status)
}

export function readPaymentAttempt(userId: string, businessId: string, invoiceId: string): CreateTransactionPaymentInput | undefined {
  const raw = localStorage.getItem(key(userId, businessId) + ':payment:' + invoiceId)
  if (!raw) return undefined
  const input = createTransactionPaymentSchema.parse(JSON.parse(raw))
  if (input.kind !== 'payment-in' || input.allocations?.length !== 1 || input.allocations[0]?.transactionId !== invoiceId) throw new Error('Invalid pending invoice payment recovery record.')
  return input
}
export function writePaymentAttempt(userId: string, businessId: string, invoiceId: string, input: CreateTransactionPaymentInput | null) {
  const storageKey = key(userId, businessId) + ':payment:' + invoiceId
  if (input === null) localStorage.removeItem(storageKey)
  else {
    const stored = readPaymentAttempt(userId, businessId, invoiceId)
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

