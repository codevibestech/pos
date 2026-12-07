import { CREATE_SALES_INVOICE_PATH, SALES_INVOICE_DETAIL_PATH, restrictPreviewWorkspace, usePreviewWorkspace, type WorkspaceUIAdapter } from '@pos/ui'
import { useAuth } from '../../features/auth/AuthProvider.tsx'
import { creationStore, readBusiness, sessionController } from '../../features/auth/session.ts'
import type { BusinessCreationDraft } from '@pos/contracts'
import { usePartiesAdapter } from '@pos/ui/parties'
import { AGEING_REPORT_PATH, PARTIES_PATH, PARTY_OUTSTANDING_REPORT_TYPE, REPORT_SHOW_PATH } from '../../config.ts'
import { readWebPartyWorkspace, runWebPartyWorkspace } from '../../features/parties/partiesAdapter.ts'
import { generatePath, useNavigate, useLocation } from 'react-router-dom'

export function useWorkspaceAdapter() {
  const navigate = useNavigate()
  const location = useLocation()
  const auth=useAuth()
  const preview=usePreviewWorkspace(null,{emptyParties:true})
  const reportPath = location.pathname.replace(/\/$/, '')
  const loadReportCategories = reportPath === AGEING_REPORT_PATH ||
    (reportPath === REPORT_SHOW_PATH && new URLSearchParams(location.search).get('report_type') === PARTY_OUTSTANDING_REPORT_TYPE)
  const parties=usePartiesAdapter(PARTIES_PATH, runWebPartyWorkspace, CREATE_SALES_INVOICE_PATH, readWebPartyWorkspace, loadReportCategories)
  const { userId, businessId } = auth.context ?? {}
  const partyFinancials: WorkspaceUIAdapter['partyFinancials'] = userId && businessId ? {
    scope: userId + ':' + businessId,
    transactions: (query) => readBusiness({ userId, businessId }, api => api.transactions.list(query)),
    ledger: (id, query) => readBusiness({ userId, businessId }, api => api.parties.ledger(id, query)),
    outstanding: (query) => readBusiness({ userId, businessId }, api => api.reports.outstanding(query)),
    ageing: (query) => readBusiness({ userId, businessId }, api => api.reports.ageing(query)),
    listParties: (query) => readBusiness({ userId, businessId }, api => api.parties.list(query)),
    salesInvoicePath: id => generatePath(SALES_INVOICE_DETAIL_PATH, { invoiceId: id }),
  } : undefined
  let pending:ReturnType<typeof creationStore.read>=null
  let reason:string|undefined
  try { pending=creationStore.read();if(pending&&pending.userId!==auth.context?.userId)reason='A pending business draft belongs to another account. Sign in with that account to recover it.' }
  catch(error){reason=error instanceof Error?error.message:'Creation recovery storage is unavailable.'}
  return {
    ...restrictPreviewWorkspace(preview),
    ...parties,
    ...(partyFinancials ? { partyFinancials } : {}),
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
