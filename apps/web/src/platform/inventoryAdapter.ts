import { createBatchedInventoryTransport } from '@pos/api-client'
import { sessionController } from './session'

export const runWebInventoryWorkspace = createBatchedInventoryTransport(({ userId, businessId }, work) =>
  sessionController.withBusiness(userId, businessId, work))
