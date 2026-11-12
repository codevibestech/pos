import { useNavigate } from 'react-router-dom'
import { InventoryView, LiveInventoryView } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { useInventoryIntegration } from '../platform/useInventoryIntegration'
import { BARCODE_PRINT_PATH } from '../config'

const barcodePrintHref = (id: string) => BARCODE_PRINT_PATH + '?' + new URLSearchParams({ printItems: id })

function InventoryWorkspace({ userId, businessId, canWrite, showGodowns, businessName }: { userId: string; businessId: string; canWrite: boolean; showGodowns: boolean; businessName: string }) {
  const navigate = useNavigate()
  const integration = useInventoryIntegration({ userId, businessId, canWrite, showGodowns })
  return <div className="workspace-list-panel">{showGodowns ? <LiveInventoryView inventory={integration} showGodowns onToggleGodowns={() => { void navigate('/app/home/items') }} /> : <InventoryView inventory={integration} businessName={businessName}
    barcodePrintHref={barcodePrintHref} onPrintBarcode={id => { void navigate(barcodePrintHref(id)) }} />}</div>
}

export default function Inventory({ showGodowns = false }: { showGodowns?: boolean }) {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  return <InventoryWorkspace key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canWrite={context.role === 'owner'} showGodowns={showGodowns} businessName={session?.businesses.find(row => row.id === context.businessId)?.name ?? 'My Business'} />
}
