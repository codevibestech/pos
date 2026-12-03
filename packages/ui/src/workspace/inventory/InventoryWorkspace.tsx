import type { BarcodePrintSettings } from '@pos/contracts'
import type { InventoryWorkspaceTransport } from '@pos/api-client'
import { Link } from 'react-router-dom'
import { AsyncError } from '../../components/AsyncState.tsx'
import { GodownManagementView } from './GodownManagement.tsx'
import InventoryView from './Inventory.tsx'
import { useInventoryIntegration } from './useInventoryIntegration.ts'
import '../parties.css'

export { useInventoryIntegration } from './useInventoryIntegration.ts'
export { inventoryQueryKeys, itemSettingsQueryKey } from './InventoryIntegration.ts'
export { LowStockSummaryView } from './LowStockSummary.tsx'

export function InventoryReportPending({ backTo }: { backTo: string }) {
  return <AsyncError title="This inventory report is still in development."><Link to={backTo}>Back to Inventory</Link></AsyncError>
}

export function InventoryWorkspaceView({ userId, businessId, businessName, canWrite, showGodowns, request, barcodePrint, invoiceSettingsHref, showListRefreshIndicator, enableItemManagement = false }: {
  userId: string
  businessId: string
  businessName: string
  canWrite: boolean
  showGodowns: boolean
  request: InventoryWorkspaceTransport
  invoiceSettingsHref?: string
  showListRefreshIndicator?: boolean
  enableItemManagement?: boolean
  barcodePrint?: { settings: BarcodePrintSettings; href: (id: string) => string; open: (id: string) => void }
}) {
  const { inventory, ...godowns } = useInventoryIntegration({ userId, businessId, canWrite, showGodowns, pagedCatalogue: !showGodowns, invoiceSettingsHref, enableItemManagement }, request)
  return <div className="workspace-list-panel">{showGodowns
    ? <GodownManagementView inventory={inventory} {...godowns} />
    : <InventoryView inventory={inventory} businessName={businessName} barcodePrintSettings={barcodePrint?.settings}
        showListRefreshIndicator={showListRefreshIndicator}
        {...(barcodePrint && { barcodePrintHref: barcodePrint.href, onPrintBarcode: barcodePrint.open })} />}
  </div>
}
