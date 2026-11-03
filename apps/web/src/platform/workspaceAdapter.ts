import { usePreviewWorkspace } from '@pos/ui'
import type { UserProfile, WorkspaceUIAdapter } from '@pos/ui'

/** App integration point. Replace callbacks/data here with this platform's services. */
export function useWorkspaceAdapter(currentUser: UserProfile | null): WorkspaceUIAdapter {
  const preview = usePreviewWorkspace(currentUser, { emptyParties: true })
  return { ...preview }
}
