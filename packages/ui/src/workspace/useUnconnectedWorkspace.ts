import { restrictPreviewWorkspace } from './restrictPreviewWorkspace.ts';
import { usePreviewWorkspace } from './usePreviewWorkspace.ts';

/** Workspace layouts available before module APIs are connected. */
export function useUnconnectedWorkspace() {
  const preview = usePreviewWorkspace(null, { emptyParties: true });
  return {
    ...restrictPreviewWorkspace(preview),
    businessCreationUnavailableReason: 'Business creation form integration is pending. No business will be created.',
    createBusiness: () => { throw new Error('Business creation form integration is pending. No business was created.'); },
  };
}
