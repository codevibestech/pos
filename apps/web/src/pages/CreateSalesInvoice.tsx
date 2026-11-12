import { useState } from 'react'
import { AsyncError, ContentSkeleton, CreateItemPreview, CreateSalesInvoiceView, SALES_INVOICES_PATH } from '@pos/ui'
import { useInventoryIntegration } from '@pos/ui/inventory'
import { useQuery } from '@tanstack/react-query'
import { uuidSchema } from '@pos/contracts'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../platform/AuthProvider'
import { sessionController } from '../platform/session'
import { runWebInventoryWorkspace } from '../platform/inventoryAdapter'

export default function CreateSalesInvoice({ creditNote = false }: { creditNote?: boolean }) {
  const { context, session } = useAuth()
  const route = useParams()
  const [params] = useSearchParams()
  const invoiceId = creditNote ? params.get('convertible_id') ?? undefined : route.invoiceId
  const duplicate = Boolean(invoiceId) && params.get('mode') === 'duplicate'
  const liveId = uuidSchema.safeParse(invoiceId)
  const invoice = useQuery({
    queryKey: ['sales-invoice', context?.userId, context?.businessId, invoiceId],
    enabled: !!context?.businessId && liveId.success,
    retry: false,
    queryFn: () => sessionController.withBusiness(context!.userId, context!.businessId!, api => api.transactions.get(liveId.data!)),
  })
  if (!context?.businessId) return null
  if (creditNote && !liveId.success && !/^sample-(27|28|29|30)$/.test(invoiceId ?? '')) return <AsyncError title="Select a sales invoice to issue a credit note."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  if (liveId.success && !invoice.data && !invoice.isError && !invoice.isPaused) return <ContentSkeleton label="Loading sales invoice" />
  if (liveId.success && invoice.data?.transaction.kind !== 'sale') return <AsyncError title="Could not load this sales invoice."><Link to={SALES_INVOICES_PATH}>Back to Sales Invoices</Link></AsyncError>
  const { userId, businessId } = context
  return <CreateSalesInvoiceView key={userId + ':' + businessId + ':' + (invoiceId ?? '') + ':' + duplicate + ':' + creditNote}
    creditNote={creditNote}
    duplicate={duplicate}
    businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'}
    invoiceId={invoiceId} posted={invoice.data?.transaction}
    partyScope={userId + ':' + businessId}
    renderCreateItem={context.role === 'owner' ? onClose => <CreateInvoiceItem userId={userId} businessId={businessId}
      businessName={session?.businesses.find(business => business.id === businessId)?.name ?? 'My Business'} onClose={onClose} /> : undefined}
    showPurchasePrice={context.role === 'owner'}
    loadGodowns={itemId => sessionController.withBusiness(userId, businessId, async api => {
      const [locations, stock] = await Promise.all([api.inventory.listGodowns(), api.inventory.balances({ itemId })])
      return locations.godowns.filter(location => !location.archived).map(location => ({
        id: location.id, name: location.name,
        stock: stock.balances.find(balance => balance.godownId === location.id)?.qtyMilli ?? 0,
      }))
    })}
    loadItems={() => sessionController.withBusiness(userId, businessId, async api => {
      const [catalog, categories] = await Promise.all([api.inventory.listItems(), api.items.categories()])
      return { items: catalog.items, categories: categories.categories }
    })}
    loadBankAccounts={() => sessionController.withBusiness(userId, businessId, async api =>
      (await api.bankAccounts.list()).bankAccounts)}
    loadParty={id => sessionController.withBusiness(userId, businessId, async api => (await api.parties.get(id)).party)}
    loadParties={search => sessionController.withBusiness(userId, businessId, async api =>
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
