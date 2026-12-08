import { createOnlineWorkspaceClient } from '@pos/api-client'
import type { OnlineWorkspaceArea, WorkspaceActorScope } from '@pos/contracts'
import { desktopAuth } from './auth'

export function desktopOnlineClient<A extends OnlineWorkspaceArea>(scope: WorkspaceActorScope, area: A) {
  return createOnlineWorkspaceClient(area, (operation, args) => desktopAuth.onlineRequest({ scope: { userId: scope.userId, businessId: scope.businessId }, area, operation, args }))
}
