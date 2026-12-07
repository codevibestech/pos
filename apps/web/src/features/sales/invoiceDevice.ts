import { financialYearTag, formatInvoiceNumber } from '@pos/domain'
import { uuidSchema } from '@pos/contracts'
import { uuidv7 } from 'uuidv7'
import { readSession, sessionController } from '../auth/session.ts'

export function browserInvoicePrefix(businessId: string, date: string) {
  const saved = readSession()
  if (!saved?.counterCode || !saved.deviceId || saved.businessId !== businessId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined
  return formatInvoiceNumber(saved.counterCode, financialYearTag(Number(date.slice(0, 4)), Number(date.slice(5, 7))), 1).slice(0, -4)
}
export async function registerInvoiceBrowser(userId: string, businessId: string) {
  const storageKey = 'pos.web.invoice-device.v1:' + userId + ':' + businessId
  let deviceId = localStorage.getItem(storageKey)
  if (deviceId && !uuidSchema.safeParse(deviceId).success) throw new Error('Stored browser device identity is invalid. Contact support before registering a replacement.')
  if (!deviceId) { deviceId = uuidv7(); localStorage.setItem(storageKey, deviceId) }
  await sessionController.registerBusinessDevice(userId, businessId, { deviceId, deviceLabel: 'Web browser', platform: 'web' })
}
