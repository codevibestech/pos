import { restrictPreviewWorkspace, usePreviewWorkspace } from '@pos/ui'

/** Creation metadata still needs existing profile API integration. */
export function useWorkspaceAdapter() {
  const preview = usePreviewWorkspace(null, { emptyParties: true })
  return {
    ...restrictPreviewWorkspace(preview),
    businessCreationUnavailableReason: 'Business creation form integration is pending. No business will be created.',
    createBusiness: () => {
      throw new Error('Business creation form integration is pending. No business was created.')
    },
  }
}
