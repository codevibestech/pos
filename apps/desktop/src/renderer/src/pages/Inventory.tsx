import { InventoryWorkspaceView } from '@pos/ui/inventory'
import { useAuth } from '@pos/ui/auth'
import { desktopAuth } from '../platform/auth'

export default function Inventory({ showGodowns = false }: { showGodowns?: boolean }) {
  const { context, session } = useAuth()
  if (!context?.businessId) return <p className="p-6">Select a business to view inventory.</p>
  const { userId, businessId, role } = context
  const businessName = session?.businesses.find(row => row.id === businessId)?.name ?? 'My Business'
  return <InventoryWorkspaceView key={userId + ':' + businessId + ':' + showGodowns}
    userId={userId} businessId={businessId} businessName={businessName} canWrite={role === 'owner'}
    showGodowns={showGodowns} request={desktopAuth.inventoryRequest} />
}
