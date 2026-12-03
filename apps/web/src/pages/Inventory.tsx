import { useNavigate } from 'react-router-dom'
import { InventoryWorkspaceView } from '@pos/ui/inventory'
import { useAuth } from '../platform/AuthProvider'
import { runWebInventoryWorkspace } from '../platform/inventoryAdapter'
import { readBarcodePrintSettings } from '../platform/barcodePrintSettings'
import { BARCODE_PRINT_PATH } from '../config'

const barcodePrintHref = (id: string) => BARCODE_PRINT_PATH + '?' + new URLSearchParams({ printItems: id })

export default function Inventory({ showGodowns = false }: { showGodowns?: boolean }) {
  const navigate = useNavigate()
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  const { userId, businessId, role } = context
  const businessName = session?.businesses.find(row => row.id === businessId)?.name ?? 'My Business'
  return <InventoryWorkspaceView key={userId + ':' + businessId}
    userId={userId} businessId={businessId} businessName={businessName} canWrite={role === 'owner'}
    showGodowns={showGodowns} request={runWebInventoryWorkspace} invoiceSettingsHref="/app/settings/invoice"
    showListRefreshIndicator={false} enableItemManagement
    barcodePrint={{
      settings: readBarcodePrintSettings(businessId),
      href: barcodePrintHref,
      open: id => { void navigate(barcodePrintHref(id)) },
    }} />
}
