import type { AdjustStockRequest, CreateGodownRequest, CreateItemRequest, Godown, OpeningStockRequest, PatchGodownRequest, TransferStockRequest, UpdateItemRequest, inventoryListResponseSchema, stockBalanceResponseSchema, stockHistoryResponseSchema } from '@pos/contracts'

export type InventoryCatalog = ReturnType<typeof inventoryListResponseSchema.parse>
export type InventoryItem = InventoryCatalog['items'][number]
export type InventoryBalance = ReturnType<typeof stockBalanceResponseSchema.parse>
export type InventoryHistory = ReturnType<typeof stockHistoryResponseSchema.parse>

export type InventoryRead<T> = { data: T | undefined; pending: boolean; refreshing: boolean; error: boolean; retry: () => void }

export interface InventoryIntegration {
  canWrite: boolean
  catalog: InventoryRead<InventoryCatalog>
  godowns: InventoryRead<Godown[]>
  balances: InventoryRead<InventoryBalance>
  history: InventoryRead<InventoryHistory>
  itemId: string | undefined
  selectItem: (id: string | undefined) => void
  selectBalanceItem?: (id: string | undefined) => void
  offset: number
  setOffset: (offset: number) => void
  createItem: (input: CreateItemRequest) => Promise<void>
  updateItem: (id: string, input: UpdateItemRequest) => Promise<void>
  removeItem: (id: string) => Promise<void>
  createGodown: (input: CreateGodownRequest) => Promise<void>
  patchGodown: (id: string, input: PatchGodownRequest) => Promise<void>
  openingStock: (input: OpeningStockRequest) => Promise<void>
  adjustStock: (input: AdjustStockRequest) => Promise<void>
  transfer: (input: TransferStockRequest) => Promise<void>
}
