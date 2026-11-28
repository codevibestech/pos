import { useQuery } from '@tanstack/react-query'
import { inventoryQueryKeys } from '@pos/ui/inventory'
import { AsyncError, BarcodePrintingView, ContentSkeleton } from '@pos/ui'
import { BARCODE_PRINT_JOB_LIMIT, uuidSchema } from '@pos/contracts'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../platform/AuthProvider'
import { readBarcodePrintSettings } from '../platform/barcodePrintSettings'
import { printBarcodes } from '../platform/printBarcode'
import { readBusiness } from '../platform/session'

export default function BarcodePrinting() {
  const { context, session } = useAuth()
  const [params] = useSearchParams()
  const userId = context?.userId
  const businessId = context?.businessId
  const printItems = params.get('printItems') ?? ''
  const ids = [...new Set(printItems.split(',').filter(id => uuidSchema.safeParse(id).success))].slice(0, BARCODE_PRINT_JOB_LIMIT)
  const items = useQuery({
    queryKey: inventoryQueryKeys(userId ?? '', businessId ?? '').catalog,
    enabled: Boolean(userId && businessId),
    retry: false,
    queryFn: () => readBusiness({ userId: userId!, businessId: businessId! }, api => api.inventory.listItems()),
  })
  if (!userId || !businessId) return null
  if (!items.data) return items.isError || items.isPaused
    ? <AsyncError title="Could not load items for barcode printing." onRetry={() => { void items.refetch() }} />
    : <ContentSkeleton label="Loading items for barcode printing" />
  const business = session?.businesses.find(row => row.id === businessId)
  const initialItem = ids.find(id => items.data.items.some(item => item.id === id))
  return <BarcodePrintingView key={userId + ':' + businessId + ':' + printItems} items={items.data.items}
    initialIds={ids} businessName={business?.name ?? 'My Business'} settings={readBarcodePrintSettings(businessId)} onPrint={printBarcodes}
    backPath={'/app/home/items' + (initialItem ? '?' + new URLSearchParams({ item: initialItem }) : '')} />
}
