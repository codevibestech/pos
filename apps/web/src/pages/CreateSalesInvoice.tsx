import { useState } from 'react'
import { AsyncError, ContentSkeleton, CreateItemPreview, CreateSalesInvoiceView, SALES_INVOICES_PATH } from '@pos/ui'
import { inventoryQueryKeys, useInventoryIntegration } from '@pos/ui/inventory'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { workspaceReadPolicy } from '@pos/ui/query-policy'
import { uuidSchema } from '@pos/contracts'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../platform/AuthProvider'
import { readBusiness } from '../platform/session'
import { runWebInventoryWorkspace } from '../platform/inventoryAdapter'
import { PARTIES_PATH } from '../config'

export default function CreateSalesInvoice({ creditNote = false }: { creditNote?: boolean }) {
  const cache = useQueryClient()
  const { context, session } = useAuth()
  const route = useParams()
  const [params] = useSearchParams()
  const invoiceId = creditNote ? params.get('convertible_id') ?? undefined : route.invoiceId
  const duplicate = Boolean(invoiceId) && params.get('mode') === 'duplicate'
  const liveId = uuidSchema.safeParse(invoiceId)
  const partyId = params.get('partyId')
  const initialPartyId = uuidSchema.safeParse(partyId)
  const initialParty = useQuery({
    queryKey: ['invoice-party-profile', context?.userId + ':' + context?.businessId, partyId],
    enabled: !!context?.businessId && !invoiceId && initialPartyId.success,
    retry: false,
    queryFn: () => readBusiness({ userId: context!.userId, businessId: context!.businessId! }, async api => (await api.parties.get(initialPartyId.data!)).party),
  })
  const invoice = useQuery({
    queryKey: ['sales-invoice', context?.userId, context?.businessId, invoiceId],
    enabled: !!context?.businessId && liveId.success,
    retry: false,
    queryFn: () => readBusiness({ userId: context!.userId, businessId: context!.businessId! }, api => api.transactions.get(liveId.data!)),
  })
  if (!context?.businessId) return null
  if (!invoiceId && partyId !== null) {
    if (!initialPartyId.success) return <AsyncError title="Invalid party selected."><Link to={PARTIES_PATH}>Back to Parties</Link></AsyncError>
    if (initialParty.isError || initialParty.isPaused) return <AsyncError title="Could not load the selected party." onRetry={() => { void initialParty.refetch() }}><Link to={PARTIES_PATH}>Back to Parties</Link></AsyncError>
    if (!initialParty.data) return <ContentSkeleton label="Loading selected party" />
  }
  if (creditNote && !liveId.success && !/^sample-(27|28|29|30)$/.test(invoiceId ?? '')) return <AsyncError title="Select a sales invoice to issue a credit note."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  if (liveId.success && !invoice.data && !invoice.isError && !invoice.isPaused) return <ContentSkeleton label="Loading sales invoice" />
  if (liveId.success && invoice.data?.transaction.kind !== 'sale') return <AsyncError title="Could not load this sales invoice."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  const { userId, businessId } = context
  const keys = inventoryQueryKeys(userId, businessId)
  const scope = { userId, businessId }
  return <CreateSalesInvoiceView key={userId + ':' + businessId + ':' + (invoiceId ?? '') + ':' + duplicate + ':' + creditNote + ':' + (partyId ?? '')}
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
      const [locations, stock] = await Promise.all([
        cache.fetchQuery({ ...workspaceReadPolicy, queryKey: keys.godowns, queryFn: () => readBusiness(scope, async api => (await api.inventory.listGodowns()).godowns) }),
        cache.fetchQuery({ ...workspaceReadPolicy, queryKey: [...keys.prefix, 'balances', itemId], queryFn: () => readBusiness(scope, api => api.inventory.balances({ itemId })) }),
      ])
      return locations.filter(location => !location.archived).map(location => ({
        id: location.id, name: location.name,
        stock: stock.balances.find(balance => balance.godownId === location.id)?.qtyMilli ?? 0,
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
