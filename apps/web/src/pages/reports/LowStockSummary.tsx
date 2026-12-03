import { LowStockSummaryView } from '@pos/ui/inventory'
import { useAuth } from '../../platform/AuthProvider'
import { runWebInventoryWorkspace } from '../../platform/inventoryAdapter'

export default function LowStockSummary() {
  const { context } = useAuth()
  if (!context?.businessId) return null
  const { userId, businessId } = context

  return <LowStockSummaryView key={`${userId}:${businessId}`} userId={userId} businessId={businessId}
    request={runWebInventoryWorkspace} itemsHref="/app/home/items" />
}
