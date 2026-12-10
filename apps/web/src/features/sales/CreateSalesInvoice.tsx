import { useMemo, useRef, useState } from 'react'
import { Button, WorkspaceTitle, AsyncError, ContentSkeleton, CreateItemPreview, CreateSalesInvoiceView, onlineInvoiceSelections, SALES_INVOICES_PATH, toast, useUIAction } from '@pos/ui'
import { quotationInvoicePrefill, quotationQueryKey } from '@pos/ui/quotations'
import { uuidv7 } from 'uuidv7'
import { inventoryQueryKeys, useInventoryIntegration } from '@pos/ui/inventory'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { financialInvalidationKeys, workspaceReadPolicy } from '@pos/ui/query-policy'
import { PURCHASE_INVOICES_PATH, QUOTATIONS_PATH, onlineInvoicePreviewSchema, uuidSchema, type OnlineInvoicePreviewInput, type PreviewInvoiceResponse, type CreateTransactionInput } from '@pos/contracts'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider.tsx'
import { readBusiness, sessionController } from '../auth/session.ts'
import { runWebInventoryWorkspace } from '../inventory/inventoryAdapter.ts'
import { PARTIES_PATH } from '../../config.ts'
import { clearInvoiceAttempt, definitiveInvoiceRejection, readInvoiceAttempt, rememberInvoiceAttempt, withInvoiceAttemptLock } from './invoiceRecovery.ts'
import { browserInvoicePrefix, registerInvoiceBrowser } from './invoiceDevice.ts'
import { executeOnlineOrderAttempt } from '../online-orders/onlineOrderRecovery.ts'
import { ApiError } from '@pos/api-client'
import { createInvoiceInventory } from './invoiceInventory.ts'

export default function CreateSalesInvoice({ onlineOrderId, kind = 'sale' }: { onlineOrderId?: string; kind?: 'sale' | 'purchase' }) {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  const { userId, businessId, role } = context
  const businessName = session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'
  return <ScopedCreateSalesInvoice key={kind + ':' + userId + ':' + businessId} kind={kind} userId={userId} businessId={businessId}
    canWrite={role === 'owner'} businessName={businessName} onlineOrderId={onlineOrderId} />
}

function ScopedCreateSalesInvoice({ userId, businessId, canWrite, businessName, onlineOrderId, kind }: {
  kind: 'sale' | 'purchase'; userId: string; businessId: string; canWrite: boolean; businessName: string; onlineOrderId: string | undefined
}) {
  const listingPath = kind === 'purchase' ? PURCHASE_INVOICES_PATH : SALES_INVOICES_PATH
  const label = kind === 'purchase' ? 'purchase invoice' : 'sales invoice'
  const review = useRef<{ request: OnlineInvoicePreviewInput; resolved: PreviewInvoiceResponse['input']; token: string | null } | null>(null)
  const cache = useQueryClient()
  const inventory = useMemo(() => createInvoiceInventory(cache, { userId, businessId }, kind), [cache, userId, businessId, kind])
  const scope = { userId, businessId }
  const navigate = useNavigate()
  const [generation, setGeneration] = useState(0)
  const [recovery, setRecovery] = useState<{ input?: CreateTransactionInput; error?: string }>(() => {
    try { const input = readInvoiceAttempt(userId, businessId, kind); return input ? { input } : {} }
    catch (failure) { return { error: failure instanceof Error ? failure.message : 'Invoice recovery storage is unavailable.' } }
  })
  const recoveryAction = useUIAction()
  const [recoveryError, setRecoveryError] = useState('')
  const route = useParams()
  const [params] = useSearchParams()
  const invoiceId = onlineOrderId ? undefined : route.invoiceId
  const duplicate = Boolean(invoiceId) && params.get('mode') === 'duplicate'
  const liveId = uuidSchema.safeParse(invoiceId)
  const partyId = params.get('partyId')
  const initialPartyId = uuidSchema.safeParse(partyId)
  const initialParty = useQuery({
    queryKey: ['invoice-party-profile', userId + ':' + businessId, partyId],
    enabled: !invoiceId && initialPartyId.success && !recovery.input && !recovery.error,
    retry: false,
    queryFn: () => readBusiness(scope, async api => (await api.parties.get(initialPartyId.data!)).party),
  })
  const invoice = useQuery({
    queryKey: ['sales-invoice', userId, businessId, invoiceId],
    enabled: liveId.success && !recovery.input && !recovery.error,
    retry: false,
    queryFn: () => readBusiness(scope, api => api.transactions.get(liveId.data!)),
  })
  const source = useQuery({
    ...workspaceReadPolicy,
    queryKey: ['online-order-conversion', userId, businessId, onlineOrderId],
    enabled: Boolean(onlineOrderId),
    queryFn: () => readBusiness(scope, api => api.onlineOrders.detail(onlineOrderId!)),
  })
  // Converting a saved quotation (DWP-039): Quotations links here with ?quotationId=&partyId=.
  const quotationParam = kind === 'sale' && !onlineOrderId && !invoiceId ? params.get('quotationId') : null
  const quotationId = uuidSchema.safeParse(quotationParam)
  const quotation = useQuery({
    queryKey: [...quotationQueryKey(userId + ':' + businessId), 'detail', quotationParam],
    enabled: quotationId.success && !recovery.input && !recovery.error,
    retry: false,
    queryFn: () => readBusiness(scope, api => api.quotations.get(quotationId.data!)),
  })
  const sourceCatalog = useQuery({
    ...workspaceReadPolicy,
    queryKey: inventoryQueryKeys(userId, businessId).catalog,
    enabled: Boolean(onlineOrderId) || quotationId.success,
    queryFn: () => readBusiness(scope, api => api.inventory.listItems()),
  })
  const postInvoice = (input: CreateTransactionInput) => withInvoiceAttemptLock(userId, businessId, async () => {
    const previous = readInvoiceAttempt(userId, businessId, kind)
    rememberInvoiceAttempt(userId, businessId, input)
    try {
      const result = await sessionController.withBusiness(userId, businessId, api => api.transactions.create(input))
      clearInvoiceAttempt(userId, businessId, kind)
      cache.setQueryData(['sales-invoice', userId, businessId, result.transaction.id], result)
      void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
      return result.transaction.id
    } catch (failure) {
      if (!previous && definitiveInvoiceRejection(failure)) clearInvoiceAttempt(userId, businessId, kind)
      throw failure
    }
  })
  if (recovery.error) return <AsyncError title={recovery.error} />
  if (recovery.input) return <div className="grid gap-3 p-4"><WorkspaceTitle>Recover invoice save</WorkspaceTitle><p>Invoice {recovery.input.number} has an unconfirmed save. Retry its original request before creating another invoice.</p>{recoveryError && <p role="alert">{recoveryError}</p>}<Button type="button" disabled={recoveryAction.pending} onClick={() => {
    void recoveryAction.run(async () => {
      try { const id = await postInvoice(recovery.input!); setRecovery({}); void navigate(listingPath + '/view/' + id, { replace: true }); return true }
      catch (failure) { setRecoveryError(failure instanceof Error ? failure.message : 'Could not recover invoice.'); return false }
    }, recovery.input)
  }}>{recoveryAction.pending ? 'Recovering…' : 'Retry original save'}</Button></div>
  if (!invoiceId && partyId !== null) {
    if (!initialPartyId.success) return <AsyncError title="Invalid party selected."><Link to={PARTIES_PATH}>Back to Parties</Link></AsyncError>
    if (initialParty.isError || initialParty.isPaused) return <AsyncError title="Could not load the selected party." onRetry={() => { void initialParty.refetch() }}><Link to={PARTIES_PATH}>Back to Parties</Link></AsyncError>
    if (!initialParty.data) return <ContentSkeleton label="Loading selected party" />
  }
  if (liveId.success && !invoice.data && !invoice.isError && !invoice.isPaused) return <ContentSkeleton label={'Loading ' + label} />
  if (liveId.success && (invoice.isError || invoice.isPaused)) return <AsyncError title={'Could not load this ' + label + '.'} onRetry={() => { void invoice.refetch() }}><Link to={listingPath}>Back to invoices</Link></AsyncError>
  if (liveId.success && invoice.data?.transaction.kind !== kind) return <AsyncError title={'Could not load this ' + label + '.'}><Link to={listingPath}>Back to invoices</Link></AsyncError>
  if (invoiceId && !liveId.success) return <AsyncError title={'Invalid ' + label + '.'}><Link to={listingPath}>Back to invoices</Link></AsyncError>
  if(onlineOrderId && (source.isError || sourceCatalog.isError || source.isPaused || sourceCatalog.isPaused))return <AsyncError title="Could not load the online order and inventory." onRetry={()=>{void source.refetch();void sourceCatalog.refetch();}}/>;
  if(onlineOrderId && (!source.data || !sourceCatalog.data))return <ContentSkeleton label="Loading online invoice draft"/>;
  const sourceOrder=source.data?.order;
  if(onlineOrderId && sourceOrder?.status!=='open')return <AsyncError title="This order is already invoiced or cancelled."><Link to={'/app/home/vouchers/quotation/view/'+onlineOrderId}>Back to quotation</Link></AsyncError>;
  const quote = quotation.data
  const quoteBack = quotationParam ? QUOTATIONS_PATH + '/manual/' + quotationParam : undefined
  if (quotationParam !== null && !quotationId.success) return <AsyncError title="Invalid quotation."><Link to={QUOTATIONS_PATH}>Back to Quotations</Link></AsyncError>
  if (quotationId.success && (quotation.isError || quotation.isPaused || sourceCatalog.isError || sourceCatalog.isPaused)) return <AsyncError title="Could not load the quotation and inventory." onRetry={() => { void quotation.refetch(); void sourceCatalog.refetch() }}><Link to={quoteBack!}>Back to quotation</Link></AsyncError>
  if (quotationId.success && (!quote || !sourceCatalog.data)) return <ContentSkeleton label="Loading quotation for invoicing" />
  if (quote && quote.status !== 'open') return <AsyncError title="This quotation is already invoiced or deleted."><Link to={quoteBack!}>Back to quotation</Link></AsyncError>
  let quotationSource
  try { if (quote && sourceCatalog.data) quotationSource = quotationInvoicePrefill(quote, sourceCatalog.data.items) }
  catch (failure) { return <AsyncError title={failure instanceof Error ? failure.message : 'Quoted items could not be loaded.'}><Link to={quoteBack!}>Back to quotation</Link></AsyncError> }
  let onlineSource;
  try {if(sourceOrder && sourceCatalog.data)onlineSource={quotationNumber:sourceOrder.quotationNumber,lines:onlineInvoiceSelections(sourceOrder.quote,sourceCatalog.data.items)};}
  catch(failure){return <AsyncError title={failure instanceof Error?failure.message:'Original items could not be loaded.'}/>;}
  return <CreateSalesInvoiceView key={userId + ':' + businessId + ':' + (onlineOrderId ?? invoiceId ?? quotationParam ?? '') + ':' + duplicate + ':' + (partyId ?? '') + ':' + generation}
    kind={kind}
    backHref={onlineOrderId ? '/app/home/vouchers/quotation/view/' + onlineOrderId : listingPath}
    onlineSource={onlineSource}
    quotationSource={quotationSource}
    liveActions={!invoiceId || duplicate ? {
      canWrite,
      numberPrefix: date => browserInvoicePrefix(businessId, date),
      registerDevice: () => registerInvoiceBrowser(userId, businessId),
      ...(sourceOrder ? {onlineQuote:sourceOrder.quote}:{}),
      preview:async input=>{
        if(!onlineOrderId || !sourceOrder)return sessionController.withBusiness(userId,businessId,api=>api.transactions.preview(input));
        const { shippingAddressId: _shippingAddressId, ...invoice } = input;
        const request=onlineInvoicePreviewSchema.parse({baseVersion:sourceOrder.version,invoice});
        const result=await sessionController.withBusiness(userId,businessId,api=>api.onlineOrders.invoicePreview(onlineOrderId,request));
        review.current={request,resolved:result.preview.input,token:result.reviewToken};return result.preview;
      },
      post:async input=>{
        if(quote){
          const id=await postInvoice(input)
          // The invoice stands on its own; a refused link (e.g. converted elsewhere) is reported, not undone.
          try{await sessionController.withBusiness(userId,businessId,api=>api.quotations.convert(quote.id,{mutationId:uuidv7(),baseVersion:quote.version,invoiceId:id}))}
          catch(failure){toast.error('Invoice saved, but quotation #'+quote.number+' was not marked converted: '+(failure instanceof Error?failure.message:'try again from the quotation.'))}
          void cache.invalidateQueries({queryKey:quotationQueryKey(userId+':'+businessId)})
          return id
        }
        if(!onlineOrderId)return postInvoice(input);
        const {number,mutationId,...resolved}=input;
        const verified=review.current;
        if(!verified?.token || JSON.stringify(resolved)!==JSON.stringify(verified.resolved))throw new ApiError(409,'invoice_review_required','Preview and review the updated invoice again.');
        const result=await executeOnlineOrderAttempt(userId,businessId,{kind:'invoice',id:onlineOrderId,input:{...verified.request,number,mutationId,reviewToken:verified.token}});
        void Promise.all(financialInvalidationKeys(userId,businessId).map(queryKey=>cache.invalidateQueries({queryKey})));
        cache.setQueryData(['online-order-conversion',userId,businessId,onlineOrderId],{order:result.order});
        cache.setQueryData(['sales-invoice',userId,businessId,result.invoice.transaction.id],result.invoice);
        return result.invoice.transaction.id;
      },
      onSaved: (id, next) => {
        if (next) { void navigate(listingPath + '/create', { replace: true }); setGeneration(value => value + 1) }
        else void navigate(listingPath + '/view/' + id, { replace: true })
      },
    } : undefined}
    initialParty={!invoiceId ? initialParty.data : undefined}
    {...(!invoiceId && initialParty.data ? { backHref: quoteBack ?? PARTIES_PATH + '/' + initialParty.data.id } : {})}
    duplicate={duplicate}
    businessName={businessName}
    invoiceId={invoiceId} posted={invoice.data?.transaction}
    partyScope={userId + ':' + businessId}
    renderCreateItem={canWrite ? onClose => <CreateInvoiceItem userId={userId} businessId={businessId}
      businessName={businessName} onClose={onClose} /> : undefined}
    showPurchasePrice={canWrite}
    pagedItems
    {...inventory}
    loadBankAccounts={() => readBusiness(scope, async api =>
      (await api.bankAccounts.list()).bankAccounts)}
    loadParty={id => readBusiness(scope, async api => (await api.parties.get(id)).party)}
    loadParties={search => readBusiness(scope, async api =>
      (await api.parties.list({ search: search || undefined, perPage: 25 })).parties)} />
}

function CreateInvoiceItem({ userId, businessId, businessName, onClose }: {
  userId: string; businessId: string; businessName: string; onClose: () => void
}) {
  const { inventory } = useInventoryIntegration({ userId, businessId, canWrite: true, pagedCatalogue: true, invoiceSettingsHref: '/app/settings/invoice' }, runWebInventoryWorkspace)
  const [category, setCategory] = useState('')
  return <CreateItemPreview inventory={inventory} businessName={businessName}
    categories={inventory.categories?.data?.map(entry => entry.name) ?? []}
    category={category} onCategoryChange={setCategory} onClose={onClose} onSave={onClose} />
}
