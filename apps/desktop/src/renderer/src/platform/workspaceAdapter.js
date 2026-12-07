import { restrictPreviewWorkspace, usePreviewWorkspace } from '@pos/ui';
import { usePartiesAdapter } from '@pos/ui/parties';
import { PARTIES_PATH } from '../config';
import { desktopAuth } from './auth';
import { runDesktopPartyWorkspace } from './partiesAdapter';
export function useWorkspaceAdapter() {
    const preview = usePreviewWorkspace(null, { emptyParties: true });
    const parties = usePartiesAdapter(PARTIES_PATH, runDesktopPartyWorkspace);
    return {
        ...restrictPreviewWorkspace(preview),
        ...parties,
        getBusinessCreationDraft: async () => (await desktopAuth.businessCreationDraft()) ?? undefined,
        createBusiness: desktopAuth.completeBusinessCreation,
    };
}
