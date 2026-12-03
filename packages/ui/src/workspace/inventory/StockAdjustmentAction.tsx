import type { MouseEventHandler } from 'react'
import { Boxes } from 'lucide-react'
import { Button } from '../../components/Button.tsx'
import { FieldHint } from '../../components/FieldHint.tsx'
import type { InventoryItem } from './InventoryIntegration.ts'

export function stockAdjustmentBlockReason(
  itemType: InventoryItem['type'] | undefined,
  trackingMode: InventoryItem['tracking']['mode'] | undefined,
  canWrite = true,
) {
  if (itemType === 'service') return 'Services do not track stock.'
  if (trackingMode === 'batch') return 'Stock adjustments are unavailable for batched items.'
  if (trackingMode === 'serial') return 'Stock adjustments are unavailable for serialized items.'
  if (!canWrite) return 'Only the business owner can adjust stock.'
  return undefined
}

export function StockAdjustmentAction({ reason, onClick, withIcon = false, className }: {
  reason: string | undefined
  onClick: MouseEventHandler<HTMLButtonElement>
  withIcon?: boolean
  className?: string
}) {
  return <FieldHint label="Adjust Stock" hint={reason} inline>
    <Button type="button" className={className} disabled={Boolean(reason)} aria-description={reason} onClick={onClick}>
      {withIcon && <Boxes size={15} aria-hidden="true" />} Adjust Stock
    </Button>
  </FieldHint>
}
