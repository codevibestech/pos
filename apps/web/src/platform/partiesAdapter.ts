import { partyWorkspaceOperations, type PartyWorkspaceRunner } from '@pos/api-client'
import { sessionController } from './session'

export const runWebPartyWorkspace: PartyWorkspaceRunner = ({ userId, businessId }, work) =>
  sessionController.withBusiness(userId, businessId, api => work(partyWorkspaceOperations(api.parties)))
