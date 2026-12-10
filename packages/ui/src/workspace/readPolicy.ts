// Focus changes are not data changes. Refresh through invalidation, stale mounts
// and reconnects instead of repeating a screen's reads on every tab return.
export function retryWorkspaceRead(failureCount: number, failure: unknown) {
  // Replaying forbidden/invalid/not-found reads cannot repair them. Transient
  // network/server failures get one retry; explicit Retry remains available.
  if (failure && typeof failure === 'object' && 'status' in failure &&
    typeof failure.status === 'number' && failure.status >= 400 && failure.status < 500) return false
  return failureCount < 1
}

export const workspaceReadPolicy = { refetchOnWindowFocus: false, staleTime: 30_000, retry: retryWorkspaceRead } as const

export function financialInvalidationKeys(userId: string, businessId: string) {
  const scope = userId + ':' + businessId
  return [
    ['sales-invoices', userId, businessId], ['purchase-invoices', userId, businessId], ['sales-invoice',userId,businessId], ['financial-document',userId,businessId], ['invoice-return-history',userId,businessId], ['parties', scope, 'balances'],
    ['parties', scope, 'list'], ['parties', scope, 'summary'], ['parties', scope, 'financials'],
    ['inventory', userId, businessId, 'catalog'], ['inventory', userId, businessId, 'balances'],
    ['inventory', userId, businessId, 'history'], ['godown-stock', scope],
    ['inventory', userId, businessId, 'invoice-batches'], ['inventory', userId, businessId, 'invoice-serials'],
    ['invoice-items', scope], ['invoice-godowns', scope],
  ]
}
