import { restrictPreviewWorkspace, usePreviewWorkspace } from '@pos/ui'
import { desktopAuth } from './auth'

export function useWorkspaceAdapter() {
  const preview = usePreviewWorkspace(null, { emptyParties: true })
  return {
    ...restrictPreviewWorkspace(preview),
    getBusinessCreationDraft: async () => (await desktopAuth.businessCreationDraft()) ?? undefined,
    createBusiness: desktopAuth.completeBusinessCreation,
  }
}
