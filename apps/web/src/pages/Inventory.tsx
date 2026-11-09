import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { ApiError } from '@pos/api-client'
import { godownUuidSchema } from '@pos/contracts'
import { InventoryView, LiveInventoryView, type InventoryIntegration, type InventoryRead } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { sessionController } from '../platform/session'

function readState<T>(query: UseQueryResult<T>): InventoryRead<T> {
  return {
    data: query.data, pending: !query.data && query.isFetching, refreshing: !!query.data && query.isFetching,
    error: (query.isError && !query.isFetching) || query.isPaused, retry: () => { void query.refetch() },
  }
}

function InventoryWorkspace({ userId, businessId, canWrite, showGodowns, businessName }: { userId: string; businessId: string; canWrite: boolean; showGodowns: boolean; businessName: string }) {
  const cache = useQueryClient()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const itemParam = godownUuidSchema.safeParse(params.get('item'))
  const itemId = !showGodowns && itemParam.success ? itemParam.data : undefined
  const [offset, setOffset] = useState(0)
  const [balanceOverride, setBalanceOverride] = useState<string>()
  const balanceItem = balanceOverride ?? itemId
  const prefix = ['inventory', userId, businessId] as const
  const call = <T,>(operation: Parameters<typeof sessionController.withBusiness<T>>[2]) => sessionController.withBusiness(userId, businessId, operation)
  const catalog = useQuery({ queryKey: [...prefix, 'catalog'], queryFn: () => call(api => api.inventory.listItems()), retry: false })
  const godowns = useQuery({ queryKey: [...prefix, 'godowns'], queryFn: () => call(async api => (await api.inventory.listGodowns()).godowns), retry: false })
  const balances = useQuery({ queryKey: [...prefix, 'balances', balanceItem], enabled: !!balanceItem, queryFn: () => call(api => api.inventory.balances({ itemId: balanceItem! })), retry: false })
  const history = useQuery({ queryKey: [...prefix, 'history', itemId, offset], enabled: !!itemId, queryFn: () => call(api => api.inventory.history({ itemId: itemId!, offset })), retry: false })
  const write = async (operation: Parameters<typeof sessionController.withBusiness<unknown>>[2]) => {
    if (!canWrite) throw new Error('Only the business owner can change inventory.')
    await call(operation)
    setOffset(0)
    void cache.invalidateQueries({ queryKey: prefix })
  }

  const integration: InventoryIntegration = {
    canWrite, catalog: readState(catalog), godowns: readState(godowns), balances: readState(balances), history: readState(history),
    itemId, offset, setOffset, selectBalanceItem: setBalanceOverride, selectItem: id => {
      setParams(current => {
        const next = new URLSearchParams(current)
        if (id) next.set('item', id)
        else next.delete('item')
        return next
      })
      setOffset(0)
    },
    createItem: input => write(async api => {
      // A stable client ID lets us reconcile a lost create response before retrying.
      const { items } = await api.inventory.listItems()
      const existing = items.find(item => item.id === input.id)
      if (!existing) return api.items.create(input)
      if (existing.name !== input.name || existing.unit !== input.unit ||
          existing.hsn !== (input.hsn ?? null) || existing.salePricePaise !== input.salePricePaise ||
          existing.purchasePricePaise !== input.purchasePricePaise || existing.gstRateBp !== input.gstRateBp ||
          existing.cessRateBp !== input.cessRateBp || Boolean(existing.priceIsInclusive) !== input.priceIsInclusive ||
          existing.lowStockAtMilli !== input.lowStockAtMilli) throw new Error('An item with this ID already exists with different details. Refresh inventory.')
    }),
    updateItem: (id, input) => write(api => api.items.update(id, input)),
    removeItem: id => write(async api => {
      try { await api.items.remove(id) }
      catch (error) { if (!(error instanceof ApiError) || error.status !== 404) throw error }
    }),
    createGodown: input => write(api => api.inventory.createGodown(input)),
    patchGodown: (id, input) => write(api => api.inventory.patchGodown(id, input)),
    openingStock: input => write(api => api.inventory.openingStock(input)),
    adjustStock: input => write(api => api.inventory.adjustStock(input)),
    transfer: input => write(api => api.inventory.transfer(input)),
  }
  return <div className="workspace-list-panel">{showGodowns ? <LiveInventoryView inventory={integration} showGodowns onToggleGodowns={() => { void navigate('/app/home/items') }} /> : <InventoryView inventory={integration} businessName={businessName} />}</div>
}

export default function Inventory({ showGodowns = false }: { showGodowns?: boolean }) {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  return <InventoryWorkspace key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canWrite={context.role === 'owner'} showGodowns={showGodowns} businessName={session?.businesses.find(row => row.id === context.businessId)?.name ?? 'My Business'} />
}
