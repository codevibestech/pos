import type { QueryClient } from '@tanstack/react-query'
import type { CreateSalesInvoiceView } from '@pos/ui'
import { inventoryQueryKeys } from '@pos/ui/inventory'
import { workspaceReadPolicy } from '@pos/ui/query-policy'
import { readBusiness } from '../auth/session.ts'

type InvoiceInventory = Pick<Parameters<typeof CreateSalesInvoiceView>[0], 'loadGodowns' | 'loadItems'>
type InvoicePickerItem = Parameters<InvoiceInventory['loadGodowns']>[1]
type BusinessScope = Parameters<typeof readBusiness>[0]

export function createInvoiceInventory(cache: QueryClient, scope: BusinessScope): InvoiceInventory {
  const keys = inventoryQueryKeys(scope.userId, scope.businessId)

  async function loadStock(itemId: string, item: InvoicePickerItem) {
    const mode = item?.tracking.mode
    if (mode === 'batch') {
      const data = await cache.fetchQuery({
        ...workspaceReadPolicy,
        queryKey: [...keys.prefix, 'invoice-batches', itemId],
        queryFn: () => readBusiness(scope, api => api.inventory.listBatches({ itemId, status: 'active' })),
      })
      return { kind: 'batch' as const, data }
    }
    if (mode === 'serial') {
      const data = await cache.fetchQuery({
        ...workspaceReadPolicy,
        queryKey: [...keys.prefix, 'invoice-serials', itemId],
        queryFn: () => readBusiness(scope, api => api.inventory.listSerials({ itemId })),
      })
      return { kind: 'serial' as const, data }
    }
    const data = await cache.fetchQuery({
      ...workspaceReadPolicy,
      queryKey: [...keys.prefix, 'balances', itemId],
      queryFn: () => readBusiness(scope, api => api.inventory.balances({ itemId })),
    })
    return { kind: 'plain' as const, data }
  }

  return {
    async loadGodowns(itemId, item) {
      const availability = loadStock(itemId, item)
      const [locations, stock] = await Promise.all([
        cache.fetchQuery({
          ...workspaceReadPolicy,
          queryKey: keys.godowns,
          queryFn: () => readBusiness(scope, async api => (await api.inventory.listGodowns()).godowns),
        }),
        availability,
      ])
      const active = locations.filter(location => !location.archived)
      const activeById = new Map(active.map(location => [location.id, location]))

      if (stock.kind === 'batch') {
        return stock.data.batches.flatMap(batch => batch.balances.flatMap(balance => {
          const location = activeById.get(balance.godownId)
          if (balance.qtyMilli <= 0 || !location) return []
          return [{
            id: batch.id + ':' + balance.godownId,
            godownId: balance.godownId,
            batchId: batch.id,
            name: batch.number + ' · ' + location.name + (batch.expiresOn ? ' · Exp ' + batch.expiresOn : ''),
            stock: balance.qtyMilli,
          }]
        }))
      }
      if (stock.kind === 'serial') {
        return stock.data.serials.flatMap(serial => {
          const location = serial.godownId ? activeById.get(serial.godownId) : undefined
          if (serial.status !== 'available' || !location) return []
          return [{
            id: serial.id,
            serialId: serial.id,
            godownId: location.id,
            name: serial.number + ' · ' + location.name,
            stock: 1000,
          }]
        })
      }

      const balanceByGodown = new Map<string, number>()
      for (const balance of stock.data.balances) {
        if (!activeById.has(balance.godownId)) continue
        const total = balanceByGodown.get(balance.godownId) ?? 0
        balanceByGodown.set(balance.godownId, total + balance.qtyMilli)
      }
      return active.map(({ id, name }) => ({ id, name, stock: balanceByGodown.get(id) ?? 0 }))
    },
    async loadItems(query) {
      const [catalog, categories] = await Promise.all([
        readBusiness(scope, api => api.inventory.searchItems(query)),
        cache.fetchQuery({
          ...workspaceReadPolicy,
          queryKey: keys.categories,
          queryFn: () => readBusiness(scope, async api => (await api.items.categories()).categories),
        }),
      ])
      return { items: catalog.items, totalCount: catalog.totalCount, categories }
    },
  }
}
