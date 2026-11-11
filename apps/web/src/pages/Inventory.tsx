import { useCallback, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { ApiError } from '@pos/api-client'
import { createItemSchema, godownUuidSchema } from '@pos/contracts'
import { InventoryView, LiveInventoryView, type InventoryIntegration, type InventoryRead } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { sessionController } from '../platform/session'
import { readBarcodePrintSettings } from '../platform/barcodePrintSettings'
import { BARCODE_PRINT_PATH } from '../config'

const barcodePrintHref = (id: string) => BARCODE_PRINT_PATH + '?' + new URLSearchParams({ printItems: id })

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
  const categories = useQuery({ queryKey: [...prefix, 'categories'], queryFn: () => call(async api => (await api.items.categories()).categories), retry: false })
  const godowns = useQuery({ queryKey: [...prefix, 'godowns'], queryFn: () => call(async api => (await api.inventory.listGodowns()).godowns), retry: false })
  const balances = useQuery({ queryKey: [...prefix, 'balances', balanceItem], enabled: !!balanceItem, queryFn: () => call(api => api.inventory.balances({ itemId: balanceItem! })), retry: false })
  const history = useQuery({ queryKey: [...prefix, 'history', itemId, offset], enabled: !!itemId, queryFn: () => call(api => api.inventory.history({ itemId: itemId!, offset })), retry: false })
  const readItemActivity = useCallback((id: string) => sessionController.withBusiness(userId, businessId, async api =>
    (await api.inventory.history({ itemId: id, limit: 1 })).movements.length > 0), [userId, businessId])
  const write = async (operation: Parameters<typeof sessionController.withBusiness<unknown>>[2]) => {
    if (!canWrite) throw new Error('Only the business owner can change inventory.')
    await call(operation)
    setOffset(0)
    void cache.invalidateQueries({ queryKey: prefix })
  }
  const categoryWrite = async <T extends { category: NonNullable<typeof categories.data>[number] },>(operation: Parameters<typeof sessionController.withBusiness<T>>[2]) => {
    if (!canWrite) throw new Error('Only the business owner can change categories.')
    const { category } = await call(operation)
    cache.setQueryData<NonNullable<typeof categories.data>>([...prefix, 'categories'], rows =>
      [...(rows ?? []).filter(row => row.id !== category.id), category].sort((a, b) => a.name.localeCompare(b.name)))
    void cache.invalidateQueries({ queryKey: prefix })
    return category
  }

  const integration: InventoryIntegration = {
    canWrite, catalog: readState(catalog), categories: readState(categories), godowns: readState(godowns), balances: readState(balances), history: readState(history),
    itemSettings: {
      scope: userId + ':' + businessId,
      load: () => call(async api => (await api.itemSettings.current()).itemSettings),
      save: input => {
        if (!canWrite) throw new Error('Only the business owner can change item settings.')
        return call(async api => (await api.itemSettings.patch(input)).itemSettings)
      },
    },
    readItemActivity,
    createCategory: input => categoryWrite(api => api.items.createCategory(input)),
    updateCategory: (id, input) => categoryWrite(api => api.items.updateCategory(id, input)),
    itemId, offset, setOffset, selectBalanceItem: setBalanceOverride, selectItem: id => {
      setParams(current => {
        const next = new URLSearchParams(current)
        if (id) next.set('item', id)
        else next.delete('item')
        return next
      })
      setOffset(0)
    },
    createItem: (input, batch, opening) => write(async api => {
      // A stable client ID lets us reconcile a lost create response before retrying.
      const { items } = await api.inventory.listItems()
      const existing = items.find(item => item.id === input.id)
      if (!existing) await api.items.create(input)
      else {
        const expected = createItemSchema.parse(input)
        const stored = createItemSchema.parse({
          ...existing,
          hsn: existing.hsn ?? undefined,
          priceIsInclusive: Boolean(existing.priceIsInclusive),
          tracking: batch && existing.tracking.mode === 'batch' ? { mode: 'batch', batches: [] } : existing.tracking,
        })
        if (JSON.stringify(stored) !== JSON.stringify(expected)) throw new Error('An item with this ID already exists with different details. Refresh inventory.')
      }
      if (batch) {
        try { await api.inventory.mutateBatch(batch) }
        catch (error) {
          void cache.invalidateQueries({ queryKey: prefix })
          const rejected = error instanceof ApiError && error.status < 500
          const message = rejected
            ? 'Item was created. Batch save failed: ' + error.message
            : 'Item was created, but the batch save could not be confirmed. Retry with the same values.'
          throw Object.assign(new Error(message, { cause: error }), { status: rejected ? error.status : undefined })
        }
      }
      if (opening?.length) {
        try {
          for (const entry of opening) await api.inventory.openingStock(entry)
        } catch (error) {
          void cache.invalidateQueries({ queryKey: prefix })
          throw new Error(
            'Item was created. Opening stock is incomplete or unconfirmed. Retry with the same values to avoid posting it twice.',
            { cause: error },
          )
        }
      }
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
  return <div className="workspace-list-panel">{showGodowns ? <LiveInventoryView inventory={integration} showGodowns onToggleGodowns={() => { void navigate('/app/home/items') }} /> : <InventoryView inventory={integration} businessName={businessName}
    barcodePrintSettings={readBarcodePrintSettings(businessId)} barcodePrintHref={barcodePrintHref} onPrintBarcode={id => { void navigate(barcodePrintHref(id)) }} />}</div>
}

export default function Inventory({ showGodowns = false }: { showGodowns?: boolean }) {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  return <InventoryWorkspace key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canWrite={context.role === 'owner'} showGodowns={showGodowns} businessName={session?.businesses.find(row => row.id === context.businessId)?.name ?? 'My Business'} />
}
