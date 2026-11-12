import { runInventoryWorkspaceOperation, type InventoryWorkspaceTransport } from '@pos/api-client'
import { sessionController } from './session'

export const runWebInventoryWorkspace: InventoryWorkspaceTransport = ({ userId, businessId }, operation, args) =>
  sessionController.withBusiness(userId, businessId, (api, identity) =>
    runInventoryWorkspaceOperation(api, identity.role === 'owner', operation, args))
