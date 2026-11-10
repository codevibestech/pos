import { createPartyWorkspaceClient, type PartyWorkspaceRunner } from '@pos/api-client'
import { desktopAuth } from './auth'

export const runDesktopPartyWorkspace: PartyWorkspaceRunner = (scope, work) =>
  work(createPartyWorkspaceClient((operation, args) => desktopAuth.partyRequest(scope, operation, args)))
