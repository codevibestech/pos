import { WorkspaceUIProvider } from '@pos/ui'
import { useWorkspaceAdapter } from '../../app/workspace/useWorkspaceAdapter.ts'
import CreateSalesInvoice from '../sales/CreateSalesInvoice.tsx'

export default function LiveOnlineConversion({ orderId }: { orderId: string }) {
  const adapter = useWorkspaceAdapter()
  return <WorkspaceUIProvider value={adapter}>
    <CreateSalesInvoice onlineOrderId={orderId} />
  </WorkspaceUIProvider>
}
