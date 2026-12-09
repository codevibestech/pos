import type { OnlineStoreApi } from '@pos/ui'
import {
  bankAccountsResponseSchema, merchantOnlineOrdersResponseSchema, onlineCachedReadSchema, onlineInvoiceResponseSchema,
  onlineOrderDetailResponseSchema, onlineStorePendingSchema, onlineStoreSettingsResponseSchema, type LocalWorkspaceScope,
  type OnlineOrderConversionInput, type OnlineOrderWriteAttempt,
} from '@pos/contracts'
import { desktopAuth } from './auth'

const readSchemas = {
  'onlineStore.current': onlineStoreSettingsResponseSchema,
  'onlineOrders.list': merchantOnlineOrdersResponseSchema,
  'onlineOrders.detail': onlineOrderDetailResponseSchema,
  'bankAccounts.list': bankAccountsResponseSchema,
} as const
type ReadArea = 'onlineStore' | 'onlineOrders' | 'bankAccounts'

/** The store web address desktop opens and shares; null when DESKTOP_WEB_ORIGIN is unset. */
export function desktopWebOrigin(): string | null {
  const origin = import.meta.env.VITE_WEB_ORIGIN
  if (!origin) return null
  try { const url = new URL(origin); return /^https?:$/.test(url.protocol) ? url.origin : null } catch { return null }
}

/**
 * Online Orders over desktop IPC. Reads return the server value, or the last saved copy
 * with its time when offline. Writes and conversion stay online with durable recovery.
 */
export function desktopOnlineStore(scope: LocalWorkspaceScope, onRead: (cachedAt: string | null) => void) {
  const request = (input: object) => desktopAuth.onlineStoreRequest({ scope, ...input } as never)
  const read = (area: ReadArea, operation: string) => async (...args: unknown[]) => {
    const result = onlineCachedReadSchema.parse(await request({ action: 'read', area, operation, args }))
    onRead(result.cachedAt)
    return { value: readSchemas[`${area}.${operation}` as keyof typeof readSchemas].parse(result.value), cachedAt: result.cachedAt }
  }
  const value = <T,>(work: (...args: never[]) => Promise<{ value: T }>) => async (...args: never[]) => (await work(...args)).value
  const detail = read('onlineOrders', 'detail')
  const api = {
    onlineStore: { current: value(read('onlineStore', 'current')) },
    onlineOrders: { list: value(read('onlineOrders', 'list')), detail: value(detail) },
    bankAccounts: { list: value(read('bankAccounts', 'list')) },
  } as unknown as OnlineStoreApi
  return {
    api,
    /** Order detail with its cache time; conversion needs a live (uncached) read. */
    detail: async (id: string) => {
      const result = await detail(id)
      return { order: onlineOrderDetailResponseSchema.parse(result.value).order, cachedAt: result.cachedAt }
    },
    write: async (attempt: Exclude<OnlineOrderWriteAttempt, { kind: 'invoice' }>) => {
      const result = await request({ action: 'write', attempt })
      return attempt.kind === 'settings' ? onlineStoreSettingsResponseSchema.parse(result) : onlineOrderDetailResponseSchema.parse(result)
    },
    convert: async (orderId: string, input: OnlineOrderConversionInput) =>
      onlineInvoiceResponseSchema.parse(await request({ action: 'convert', orderId, request: input })),
    pending: async () => onlineStorePendingSchema.parse(await request({ action: 'pending' })),
    recover: () => request({ action: 'recover' }),
    release: (orderId: string) => request({ action: 'release', orderId }),
  }
}
export type DesktopOnlineStore = ReturnType<typeof desktopOnlineStore>
