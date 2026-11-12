import { useNavigate } from 'react-router-dom'
import { GodownManagementView, InventoryView, type GodownStockRow } from '@pos/ui'
import { useAuth } from '../platform/AuthProvider'
import { useInventoryIntegration } from '../platform/useInventoryIntegration'
import { readBarcodePrintSettings } from '../platform/barcodePrintSettings'
import { sessionController } from '../platform/session'
import { BARCODE_PRINT_PATH } from '../config'

const barcodePrintHref = (id: string) => BARCODE_PRINT_PATH + '?' + new URLSearchParams({ printItems: id })

function InventoryWorkspace({ userId, businessId, canWrite, showGodowns, businessName }: { userId: string; businessId: string; canWrite: boolean; showGodowns: boolean; businessName: string }) {
  const navigate = useNavigate()
  const integration = useInventoryIntegration({ userId, businessId, canWrite, showGodowns })
  return <div className="workspace-list-panel">{showGodowns ? <GodownManagementView inventory={integration} scope={userId + ':' + businessId}
    transferBatch={async input => {
      if (!canWrite) throw new Error('Only the business owner can transfer stock.')
      await sessionController.withBusiness(userId, businessId, api => api.inventory.mutateBatch(input))
    }}
    loadStock={(godownId, items) => sessionController.withBusiness(userId, businessId, async api => {
      const rows: GodownStockRow[] = []
      for (let offset = 0; offset < items.length; offset += 6) {
        const batch = await Promise.all(items.slice(offset, offset + 6).map(async (item): Promise<GodownStockRow[]> => {
          if (item.tracking.mode === 'batch') {
            const { batches } = await api.inventory.listBatches({ itemId: item.id })
            return batches.flatMap(batch => {
              const balance = batch.balances.find(row => row.godownId === godownId)
              return balance?.qtyMilli ? [{ item, batch: batch.number, batchId: batch.id, quantity: balance.qtyMilli }] : []
            })
          }
          const stock = await api.inventory.balances({ itemId: item.id, godownId })
          const quantity = stock.balances.find(row => row.godownId === godownId)?.qtyMilli ?? 0
          return quantity ? [{ item, batch: null, quantity }] : []
        }))
        rows.push(...batch.flat())
      }
      return rows
    })} /> : <InventoryView inventory={integration} businessName={businessName}
    barcodePrintSettings={readBarcodePrintSettings(businessId)} barcodePrintHref={barcodePrintHref} onPrintBarcode={id => { void navigate(barcodePrintHref(id)) }} />}</div>
}

export default function Inventory({ showGodowns = false }: { showGodowns?: boolean }) {
  const { context, session } = useAuth()
  if (!context?.businessId) return null
  return <InventoryWorkspace key={context.userId + ':' + context.businessId} userId={context.userId} businessId={context.businessId} canWrite={context.role === 'owner'} showGodowns={showGodowns} businessName={session?.businesses.find(row => row.id === context.businessId)?.name ?? 'My Business'} />
}
