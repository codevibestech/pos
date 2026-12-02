import { useRef, useState } from 'react'
import { AsyncError, ContentSkeleton, CreateItemPreview, CreateSalesInvoiceView, onlineInvoiceSelections, SALES_INVOICES_PATH, useUIAction } from '@pos/ui'
import { inventoryQueryKeys, useInventoryIntegration } from '@pos/ui/inventory'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { financialInvalidationKeys, workspaceReadPolicy } from '@pos/ui/query-policy'
import { onlineInvoicePreviewSchema, uuidSchema, type OnlineInvoicePreviewInput, type PreviewInvoiceResponse, type CreateTransactionInput } from '@pos/contracts'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../platform/AuthProvider'
import { readBusiness, sessionController } from '../platform/session'
import { runWebInventoryWorkspace } from '../platform/inventoryAdapter'
import { PARTIES_PATH } from '../config'
import { clearInvoiceAttempt, definitiveInvoiceRejection, readInvoiceAttempt, rememberInvoiceAttempt, withInvoiceAttemptLock } from '../platform/invoiceRecovery'
import { browserInvoicePrefix, registerInvoiceBrowser } from '../platform/invoiceDevice'
import { executeOnlineOrderAttempt } from '../platform/onlineOrderRecovery'
import { ApiError } from '@pos/api-client'
import CreateSalesReturn from './CreateSalesReturn'

export default function CreateSalesInvoice({ creditNote = false, onlineOrderId }: { creditNote?: boolean;onlineOrderId?:string }) {
  const { context } = useAuth()
  if (!context?.businessId) return null
  if (creditNote) return <CreateSalesReturn key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canWrite={context.role === 'owner'} />
  return <ScopedCreateSalesInvoice key={context.userId + ':' + context.businessId} creditNote={creditNote} onlineOrderId={onlineOrderId} />
}

function ScopedCreateSalesInvoice({ creditNote,onlineOrderId }: { creditNote: boolean;onlineOrderId?:string|undefined }) {
  const { context, session } = useAuth()
  const review=useRef<{request:OnlineInvoicePreviewInput;resolved:PreviewInvoiceResponse['input'];token:string|null}|null>(null)
  const cache = useQueryClient()
  const navigate = useNavigate()
  const [generation, setGeneration] = useState(0)
  const [recovery, setRecovery] = useState<{ input?: CreateTransactionInput; error?: string }>(() => {
    try { const input = readInvoiceAttempt(context!.userId, context!.businessId!); return input ? { input } : {} }
    catch (failure) { return { error: failure instanceof Error ? failure.message : 'Invoice recovery storage is unavailable.' } }
  })
  const recoveryAction = useUIAction()
  const [recoveryError, setRecoveryError] = useState('')
  const route = useParams()
  const [params] = useSearchParams()
  const invoiceId = onlineOrderId ? undefined : creditNote ? params.get('convertible_id') ?? undefined : route.invoiceId
  const duplicate = Boolean(invoiceId) && params.get('mode') === 'duplicate'
  const liveId = uuidSchema.safeParse(invoiceId)
  const partyId = params.get('partyId')
  const initialPartyId = uuidSchema.safeParse(partyId)
  const initialParty = useQuery({
    queryKey: ['invoice-party-profile', context?.userId + ':' + context?.businessId, partyId],
    enabled: !!context?.businessId && !invoiceId && initialPartyId.success && !recovery.input && !recovery.error,
    retry: false,
    queryFn: () => readBusiness({ userId: context!.userId, businessId: context!.businessId! }, async api => (await api.parties.get(initialPartyId.data!)).party),
  })
  const invoice = useQuery({
    queryKey: ['sales-invoice', context?.userId, context?.businessId, invoiceId],
    enabled: !!context?.businessId && liveId.success && !recovery.input && !recovery.error,
    retry: false,
    queryFn: () => readBusiness({ userId: context!.userId, businessId: context!.businessId! }, api => api.transactions.get(liveId.data!)),
  })
  const source=useQuery({...workspaceReadPolicy,queryKey:['online-order-conversion',context?.userId,context?.businessId,onlineOrderId],enabled:!!onlineOrderId && !!context?.businessId,queryFn:()=>readBusiness({userId:context!.userId,businessId:context!.businessId!},api=>api.onlineOrders.detail(onlineOrderId!))});
  const sourceCatalog=useQuery({...workspaceReadPolicy,queryKey:inventoryQueryKeys(context?.userId??'',context?.businessId??'').catalog,enabled:!!onlineOrderId && !!context?.businessId,queryFn:()=>readBusiness({userId:context!.userId,businessId:context!.businessId!},api=>api.inventory.listItems())});
  if (!context?.businessId) return null
  const { userId, businessId } = context
  const keys = inventoryQueryKeys(userId, businessId)
  const scope = { userId, businessId }
  const postInvoice = (input: CreateTransactionInput) => withInvoiceAttemptLock(userId, businessId, async () => {
    const previous = readInvoiceAttempt(userId, businessId)
    rememberInvoiceAttempt(userId, businessId, input)
    try {
      const result = await sessionController.withBusiness(userId, businessId, api => api.transactions.create(input))
      clearInvoiceAttempt(userId, businessId)
      cache.setQueryData(['sales-invoice', userId, businessId, result.transaction.id], result)
      void Promise.all(financialInvalidationKeys(userId, businessId).map(queryKey => cache.invalidateQueries({ queryKey })))
      return result.transaction.id
    } catch (failure) {
      if (!previous && definitiveInvoiceRejection(failure)) clearInvoiceAttempt(userId, businessId)
      throw failure
    }
  })
  if (recovery.error) return <AsyncError title={recovery.error} />
  if (recovery.input) return <div className="grid gap-3 p-4"><h1>Recover invoice save</h1><p>Invoice {recovery.input.number} has an unconfirmed save. Retry its original request before creating another invoice.</p>{recoveryError && <p role="alert">{recoveryError}</p>}<button type="button" disabled={recoveryAction.pending} onClick={() => {
    void recoveryAction.run(async () => {
      try { const id = await postInvoice(recovery.input!); setRecovery({}); void navigate(SALES_INVOICES_PATH + '/view/' + id, { replace: true }); return true }
      catch (failure) { setRecoveryError(failure instanceof Error ? failure.message : 'Could not recover invoice.'); return false }
    }, recovery.input)
  }}>{recoveryAction.pending ? 'Recovering…' : 'Retry original save'}</button></div>
  if (!invoiceId && partyId !== null) {
    if (!initialPartyId.success) return <AsyncError title="Invalid party selected."><Link to={PARTIES_PATH}>Back to Parties</Link></AsyncError>
    if (initialParty.isError || initialParty.isPaused) return <AsyncError title="Could not load the selected party." onRetry={() => { void initialParty.refetch() }}><Link to={PARTIES_PATH}>Back to Parties</Link></AsyncError>
    if (!initialParty.data) return <ContentSkeleton label="Loading selected party" />
  }
  if (liveId.success && !invoice.data && !invoice.isError && !invoice.isPaused) return <ContentSkeleton label="Loading sales invoice" />
  if (liveId.success && (invoice.isError || invoice.isPaused)) return <AsyncError title="Could not load this sales invoice." onRetry={() => { void invoice.refetch() }}><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  if (liveId.success && invoice.data?.transaction.kind !== 'sale') return <AsyncError title="Could not load this sales invoice."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  if (invoiceId && !liveId.success) return <AsyncError title="Invalid sales invoice."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  if(onlineOrderId && (source.isError || sourceCatalog.isError || source.isPaused || sourceCatalog.isPaused))return <AsyncError title="Could not load the online order and inventory." onRetry={()=>{void source.refetch();void sourceCatalog.refetch();}}/>;
  if(onlineOrderId && (!source.data || !sourceCatalog.data))return <ContentSkeleton label="Loading online invoice draft"/>;
  const sourceOrder=source.data?.order;
  if(onlineOrderId && sourceOrder?.status!=='open')return <AsyncError title="This order is already invoiced or cancelled."><Link to={'/app/home/vouchers/quotation/view/'+onlineOrderId}>Back to quotation</Link></AsyncError>;
  let onlineSource;
  try {if(sourceOrder && sourceCatalog.data)onlineSource={quotationNumber:sourceOrder.quotationNumber,lines:onlineInvoiceSelections(sourceOrder.quote,sourceCatalog.data.items)};}
  catch(failure){return <AsyncError title={failure instanceof Error?failure.message:'Original items could not be loaded.'}/>;}
  return <CreateSalesInvoiceView key={userId + ':' + businessId + ':' + (onlineOrderId ?? invoiceId ?? '') + ':' + duplicate + ':' + creditNote + ':' + (partyId ?? '') + ':' + generation}
    onlineSource={onlineSource}
    {...(onlineOrderId?{backHref:'/app/home/vouchers/quotation/view/'+onlineOrderId}:{})}
    liveActions={!creditNote && (!invoiceId || duplicate) ? {
      canWrite: context.role === 'owner',
      numberPrefix: date => browserInvoicePrefix(businessId, date),
      registerDevice: () => registerInvoiceBrowser(userId, businessId),
      ...(sourceOrder ? {onlineQuote:sourceOrder.quote}:{}),
      preview:async input=>{
        if(!onlineOrderId || !sourceOrder)return sessionController.withBusiness(userId,businessId,api=>api.transactions.preview(input));
        const {shippingAddressId,...invoice}=input;
        const request=onlineInvoicePreviewSchema.parse({baseVersion:sourceOrder.version,invoice});
        const result=await sessionController.withBusiness(userId,businessId,api=>api.onlineOrders.invoicePreview(onlineOrderId,request));
        review.current={request,resolved:result.preview.input,token:result.reviewToken};return result.preview;
      },
      post:async input=>{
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
        if (next) { void navigate(SALES_INVOICES_PATH + '/create', { replace: true }); setGeneration(value => value + 1) }
        else void navigate(SALES_INVOICES_PATH + '/view/' + id, { replace: true })
      },
    } : undefined}
    initialParty={!invoiceId ? initialParty.data : undefined}
    {...(!invoiceId && initialParty.data ? { backHref: PARTIES_PATH + '/' + initialParty.data.id } : {})}
    creditNote={creditNote}
    duplicate={duplicate}
    businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'}
    invoiceId={invoiceId} posted={invoice.data?.transaction}
    partyScope={userId + ':' + businessId}
    renderCreateItem={context.role === 'owner' ? onClose => <CreateInvoiceItem userId={userId} businessId={businessId}
      businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'} onClose={onClose} /> : undefined}
    showPurchasePrice={context.role === 'owner'}
    loadGodowns={async itemId => {
      // The picker has already loaded this catalogue. Resolve tracking from its
      // shared cache, then start locations and availability together under one scope check.
      const catalog = await cache.fetchQuery({ ...workspaceReadPolicy, queryKey: keys.catalog, queryFn: () => readBusiness(scope, api => api.inventory.listItems()) })
      const item = catalog.items.find(row => row.id === itemId)
      const availability = item?.tracking.mode === 'batch'
        ? cache.fetchQuery({ ...workspaceReadPolicy, queryKey: [...keys.prefix, 'invoice-batches', itemId], queryFn: () => readBusiness(scope, api => api.inventory.listBatches({ itemId, status: 'active' })) }).then(data => ({ kind: 'batch' as const, data }))
        : item?.tracking.mode === 'serial'
          ? cache.fetchQuery({ ...workspaceReadPolicy, queryKey: [...keys.prefix, 'invoice-serials', itemId], queryFn: () => readBusiness(scope, api => api.inventory.listSerials({ itemId })) }).then(data => ({ kind: 'serial' as const, data }))
          : cache.fetchQuery({ ...workspaceReadPolicy, queryKey: [...keys.prefix, 'balances', itemId], queryFn: () => readBusiness(scope, api => api.inventory.balances({ itemId })) }).then(data => ({ kind: 'plain' as const, data }))
      const [locations, stock] = await Promise.all([
        cache.fetchQuery({ ...workspaceReadPolicy, queryKey: keys.godowns, queryFn: () => readBusiness(scope, async api => (await api.inventory.listGodowns()).godowns) }),
        availability,
      ])
      const active = locations.filter(location => !location.archived)
      if (stock.kind === 'batch') {
        return stock.data.batches.flatMap(batch => batch.balances.filter(balance => balance.qtyMilli > 0 && active.some(location => location.id === balance.godownId)).map(balance => ({
          id: batch.id + ':' + balance.godownId, godownId: balance.godownId, batchId: batch.id,
          name: batch.number + ' · ' + active.find(location => location.id === balance.godownId)!.name + (batch.expiresOn ? ' · Exp ' + batch.expiresOn : ''), stock: balance.qtyMilli,
        })))
      }
      if (stock.kind === 'serial') {
        return stock.data.serials.filter(serial => serial.status === 'available' && active.some(location => location.id === serial.godownId)).map(serial => ({ id: serial.id, serialId: serial.id, godownId: serial.godownId!, name: serial.number + ' · ' + active.find(location => location.id === serial.godownId)!.name, stock: 1000 }))
      }
      return active.map(location => ({
        id: location.id, name: location.name,
        stock: stock.data.balances.filter(balance => balance.godownId === location.id).reduce((sum, balance) => sum + balance.qtyMilli, 0),
      }))
    }}
    loadItems={async () => {
      const [catalog, categories] = await Promise.all([
        cache.fetchQuery({ ...workspaceReadPolicy, queryKey: keys.catalog, queryFn: () => readBusiness(scope, api => api.inventory.listItems()) }),
        cache.fetchQuery({ ...workspaceReadPolicy, queryKey: keys.categories, queryFn: () => readBusiness(scope, async api => (await api.items.categories()).categories) }),
      ])
      return { items: catalog.items, categories }
    }}
    loadBankAccounts={() => readBusiness(scope, async api =>
      (await api.bankAccounts.list()).bankAccounts)}
    loadParty={id => readBusiness(scope, async api => (await api.parties.get(id)).party)}
    loadParties={search => readBusiness(scope, async api =>
      (await api.parties.list({ search: search || undefined, perPage: 25 })).parties)} />
}

function CreateInvoiceItem({ userId, businessId, businessName, onClose }: {
  userId: string; businessId: string; businessName: string; onClose: () => void
}) {
  const { inventory } = useInventoryIntegration({ userId, businessId, canWrite: true, invoiceSettingsHref: '/app/settings/invoice' }, runWebInventoryWorkspace)
  const [category, setCategory] = useState('')
  return <CreateItemPreview inventory={inventory} businessName={businessName}
    categories={inventory.categories?.data?.map(entry => entry.name) ?? []}
    category={category} onCategoryChange={setCategory} onClose={onClose} onSave={onClose} />
}
