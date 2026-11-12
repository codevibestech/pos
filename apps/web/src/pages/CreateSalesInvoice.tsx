import { useState } from 'react'
import { CreateItemPreview, CreateSalesInvoiceView } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { sessionController } from '../platform/session'
import { useInventoryIntegration } from '../platform/useInventoryIntegration'

export default function CreateSalesInvoice() {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  const { userId, businessId } = context
  return <CreateSalesInvoiceView key={userId + ':' + businessId}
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
    loadParties={search => sessionController.withBusiness(userId, businessId, async api =>
      (await api.parties.list({ search: search || undefined, perPage: 25 })).parties)} />
}

function CreateInvoiceItem({ userId, businessId, businessName, onClose }: {
  userId: string; businessId: string; businessName: string; onClose: () => void
}) {
  const inventory = useInventoryIntegration({ userId, businessId, canWrite: true })
  const [category, setCategory] = useState('')
  return <CreateItemPreview inventory={inventory} businessName={businessName}
    categories={inventory.categories?.data?.map(entry => entry.name) ?? []}
    category={category} onCategoryChange={setCategory} onClose={onClose} onSave={onClose} />
}
