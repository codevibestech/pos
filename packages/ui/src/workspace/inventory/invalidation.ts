export type InventoryChange = 'items' | 'godowns' | 'stock'

/** Keys belong to the current actor/business, including dependent invoice pickers. */
export function inventoryInvalidationKeys(userId: string, businessId: string, change: InventoryChange) {
  const prefix = ['inventory', userId, businessId]
  const scope = userId + ':' + businessId
  if (change === 'godowns') return [[...prefix, 'godowns'], ['invoice-godowns', scope]]
  const keys = [[...prefix, 'catalog'], ['invoice-items', scope]]
  if (change === 'stock') keys.push(
    [...prefix, 'balances'], [...prefix, 'history'], ['godown-stock', scope], ['invoice-godowns', scope],
    [...prefix, 'invoice-batches'], [...prefix, 'invoice-serials'],
  )
  return keys
}
