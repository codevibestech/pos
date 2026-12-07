import { createPartyWorkspaceClient } from '@pos/api-client';
import { desktopAuth } from './auth';
export const runDesktopPartyWorkspace = (scope, work) => work(createPartyWorkspaceClient((operation, args) => desktopAuth.partyRequest(scope, operation, args)));
