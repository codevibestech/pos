import { restrictPreviewWorkspace, usePreviewWorkspace, toast } from '@pos/ui'
import { useAuth } from './AuthProvider'
import { creationStore, sessionController } from './session'
import type { BusinessCreationDraft } from '@pos/contracts'
import { usePartiesAdapter } from './partiesAdapter'

export function useWorkspaceAdapter() {
  const auth=useAuth()
  const preview=usePreviewWorkspace(null,{emptyParties:true})
  const parties=usePartiesAdapter()
  let pending:ReturnType<typeof creationStore.read>=null
  let reason:string|undefined
  try { pending=creationStore.read();if(pending&&pending.userId!==auth.context?.userId)reason='A pending business draft belongs to another account. Sign in with that account to recover it.' }
  catch(error){reason=error instanceof Error?error.message:'Creation recovery storage is unavailable.'}
  return {
    ...restrictPreviewWorkspace(preview),
    ...parties,
    ...(reason?{businessCreationUnavailableReason:reason}:{}),
    getBusinessCreationDraft:()=>{const draft=creationStore.read();return draft&&draft.userId===auth.context?.userId?draft.input:undefined},
    createBusiness:async(input:BusinessCreationDraft)=>{
      await sessionController.completeBusinessCreation(input)
      toast.success('Business created and details saved.')
    },
  }
}
