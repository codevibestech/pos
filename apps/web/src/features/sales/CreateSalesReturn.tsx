import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { uuidSchema } from '@pos/contracts'
import { AsyncError, ContentSkeleton, SalesReturnEditor, SALES_INVOICES_PATH } from '@pos/ui'
import { financialInvalidationKeys, workspaceReadPolicy } from '@pos/ui/query-policy'
import { readBusiness, sessionController } from '../auth/session.ts'
import { browserInvoicePrefix, registerInvoiceBrowser } from './invoiceDevice.ts'
import { definitiveInvoiceRejection, readReturnAttempt, writeReturnAttempt, withInvoiceAttemptLock } from './invoiceRecovery.ts'
import { useAuth } from '../auth/AuthProvider.tsx'

export default function CreateSalesReturn() {
  const { context } = useAuth()
  if (!context?.businessId) return null
  const { userId, businessId, role } = context
  return <ScopedSalesReturn key={userId + ':' + businessId} userId={userId} businessId={businessId} canWrite={role === 'owner'} />
}

function ScopedSalesReturn({ userId, businessId, canWrite }: { userId: string; businessId: string; canWrite: boolean }) {
  const { session } = useAuth()
  const [params] = useSearchParams()
  const invoiceId = params.get('convertible_id') ?? ''
  const valid = uuidSchema.safeParse(invoiceId).success
  const navigate = useNavigate()
  const cache = useQueryClient()
  const source = useQuery({ ...workspaceReadPolicy, queryKey: ['sales-invoice', userId, businessId, invoiceId], enabled: valid,
    queryFn: () => readBusiness({ userId, businessId }, api => api.transactions.get(invoiceId)) })
  const previousReturns=useQuery({queryKey:['invoice-return-history',userId,businessId,invoiceId],enabled:!!source.data,
    queryFn:()=>readBusiness({userId,businessId},async api=>{const all=[];let page=1;while(true){const result=await api.transactions.list({kind:'sales-return',partyId:source.data!.transaction.partyId,page,perPage:100});all.push(...result.transactions.filter(row=>row.transaction.sourceId===invoiceId&&!row.cancellation).map(row=>row.transaction));if(page*100>=result.totalCount)break;page++;}return all;})});
  let attempt
  let recoveryError = ''
  try { if (valid) attempt = readReturnAttempt(userId, businessId, invoiceId) } catch (failure) { recoveryError = failure instanceof Error ? failure.message : 'Credit note recovery storage unavailable.' }
  if (!valid) return <AsyncError title="Select a valid sales invoice to issue a credit note."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  if (recoveryError) return <AsyncError title={recoveryError} />
  if (source.isError || source.isPaused) return <AsyncError title="Could not load original invoice." onRetry={() => { void source.refetch() }} />
  if (previousReturns.isError)return <AsyncError title="Could not load prior credit notes." onRetry={()=>{void previousReturns.refetch();}}/>;
  if (!source.data || !previousReturns.data) return <ContentSkeleton label="Loading original invoice" />
  if (source.data.transaction.kind !== 'sale' || (source.data.cancellation && !attempt)) return <AsyncError title="Credit notes require an active sales invoice."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  return <SalesReturnEditor key={invoiceId} source={source.data.transaction} previousReturns={previousReturns.data} canWrite={canWrite} initialAttempt={attempt}
    partyScope={userId + ':' + businessId} businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'}
    prefix={date => browserInvoicePrefix(businessId, date)} register={() => registerInvoiceBrowser(userId, businessId)}
    onSaved={() => { void navigate(SALES_INVOICES_PATH + '/view/' + invoiceId, { replace: true }) }}
    save={input => withInvoiceAttemptLock(userId, businessId, async () => {
      const previous = readReturnAttempt(userId, businessId, invoiceId)
      writeReturnAttempt(userId, businessId, invoiceId, input)
      try {
        await sessionController.withBusiness(userId, businessId, api => api.transactions.createReturn(input))
        writeReturnAttempt(userId, businessId, invoiceId, null)
        await cache.invalidateQueries({ queryKey: ['sales-invoice', userId, businessId, invoiceId] })
        void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
      } catch (failure) { if (!previous && definitiveInvoiceRejection(failure)) writeReturnAttempt(userId, businessId, invoiceId, null); throw failure }
    })} />
}
