import { partyWorkspaceOperations, type PartyWorkspaceRunner } from '@pos/api-client'
import { readBusiness, sessionController } from './session'

export const runWebPartyWorkspace: PartyWorkspaceRunner = ({ userId, businessId }, work) =>
  sessionController.withBusiness(userId, businessId, api => work(partyWorkspaceOperations(api.parties)))

export const readWebPartyWorkspace: PartyWorkspaceRunner = (scope, work) =>
  readBusiness(scope, api => work(partyWorkspaceOperations(api.parties)))
