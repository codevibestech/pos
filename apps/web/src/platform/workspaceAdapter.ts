import { CREATE_SALES_INVOICE_PATH, restrictPreviewWorkspace, usePreviewWorkspace } from '@pos/ui'
import { useAuth } from './AuthProvider'
import { creationStore, sessionController } from './session'
import type { BusinessCreationDraft } from '@pos/contracts'
import { usePartiesAdapter } from '@pos/ui/parties'
import { PARTIES_PATH } from '../config'
import { readWebPartyWorkspace, runWebPartyWorkspace } from './partiesAdapter'
import { useNavigate } from 'react-router-dom'

export function useWorkspaceAdapter() {
  const navigate = useNavigate()
  const auth=useAuth()
  const preview=usePreviewWorkspace(null,{emptyParties:true})
  const parties=usePartiesAdapter(PARTIES_PATH, runWebPartyWorkspace, CREATE_SALES_INVOICE_PATH, readWebPartyWorkspace)
  let pending:ReturnType<typeof creationStore.read>=null
  let reason:string|undefined
  try { pending=creationStore.read();if(pending&&pending.userId!==auth.context?.userId)reason='A pending business draft belongs to another account. Sign in with that account to recover it.' }
  catch(error){reason=error instanceof Error?error.message:'Creation recovery storage is unavailable.'}
  return {
    ...restrictPreviewWorkspace(preview),
    ...parties,
    ...(parties.partyIntegration ? { partyIntegration: {
      ...parties.partyIntegration,
      createSalesInvoice: (partyId: string) => { void navigate(CREATE_SALES_INVOICE_PATH + '?' + new URLSearchParams({ partyId })) },
    } } : {}),
    ...(reason?{businessCreationUnavailableReason:reason}:{}),
    getBusinessCreationDraft:()=>{const draft=creationStore.read();return draft&&draft.userId===auth.context?.userId?draft.input:undefined},
    createBusiness:async(input:BusinessCreationDraft)=>{
      await sessionController.completeBusinessCreation(input)
    },
  }
}
