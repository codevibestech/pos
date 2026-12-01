import type { InventorySearchPage, InventorySearchQuery, AdjustStockRequest, CreateGodownRequest, CreateItemCategoryInput, CreateItemRequest, Godown, ItemBatchMutation, OpeningStockRequest, PatchGodownRequest, PatchItemSettingsInput, TransferStockRequest, UpdateItemCategoryInput, UpdateItemRequest, RestoreItemRequest, inventoryListResponseSchema, itemCategorySchema, itemSettingsResponseSchema, stockBalanceResponseSchema, stockHistoryResponseSchema } from '@pos/contracts'

export type InventoryCatalog = ReturnType<typeof inventoryListResponseSchema.parse>
export type InventoryItem = InventoryCatalog['items'][number]
export type InventoryBalance = ReturnType<typeof stockBalanceResponseSchema.parse>
export type InventoryHistory = ReturnType<typeof stockHistoryResponseSchema.parse>
export type InventoryCategory = ReturnType<typeof itemCategorySchema.parse>
type ItemSettingsSnapshot = ReturnType<typeof itemSettingsResponseSchema.parse>['itemSettings']
export const itemSettingsQueryKey = (scope: string | undefined) => ['item-settings', scope] as const
export const inventoryQueryKeys = (userId: string, businessId: string) => ({
  prefix: ['inventory', userId, businessId] as const,
  catalog: ['inventory', userId, businessId, 'catalog'] as const,
  categories: ['inventory', userId, businessId, 'categories'] as const,
  godowns: ['inventory', userId, businessId, 'godowns'] as const,
})

export type InventoryRead<T> = { data: T | undefined; pending: boolean; refreshing: boolean; error: boolean; retry: () => void }

export interface InventoryIntegration {
  canWrite: boolean
  catalog: InventoryRead<InventoryCatalog>
  pagedCatalog?: {
    key: readonly string[]
    load: (query: InventorySearchQuery) => Promise<InventorySearchPage>
  }
  selectedItem?: InventoryRead<InventoryItem | null>
  godowns: InventoryRead<Godown[]>
  balances: InventoryRead<InventoryBalance>
  history: InventoryRead<InventoryHistory>
  readItemActivity?: (id: string) => Promise<boolean>
  itemId: string | undefined
  selectItem: (id: string | undefined) => void
  selectBalanceItem?: (id: string | undefined) => void
  offset: number
  setOffset: (offset: number) => void
  categories?: InventoryRead<InventoryCategory[]>
  itemSettings?: {
    scope: string
    invoiceSettingsHref?: string
    load: () => Promise<ItemSettingsSnapshot>
    save: (input: PatchItemSettingsInput) => Promise<ItemSettingsSnapshot>
  }
  createCategory?: (input: CreateItemCategoryInput) => Promise<InventoryCategory>
  updateCategory?: (id: string, input: UpdateItemCategoryInput) => Promise<InventoryCategory>
  createItem: (input: CreateItemRequest, batch?: Extract<ItemBatchMutation, { action: 'save' }>, opening?: readonly OpeningStockRequest[]) => Promise<void>
  updateItem: (id: string, input: UpdateItemRequest) => Promise<void>
  removeItem: (id: string, baseVersion?: number) => Promise<void>
  convertToBatch?: (input: Extract<ItemBatchMutation, { action: 'convert' }>) => Promise<void>
  restoreItem?: (id: string, input: RestoreItemRequest) => Promise<void>
  createGodown: (input: CreateGodownRequest) => Promise<void>
  patchGodown: (id: string, input: PatchGodownRequest) => Promise<void>
  openingStock: (input: OpeningStockRequest) => Promise<void>
  adjustStock: (input: AdjustStockRequest) => Promise<void>
  transfer: (input: TransferStockRequest) => Promise<void>
}
