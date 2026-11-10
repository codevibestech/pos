import { barcodeCodeSchema } from '@pos/contracts'
import { formatINR } from '@pos/domain'
import { BarcodeGraphic } from './BarcodeGraphic.tsx'

export function BarcodeLabel({ businessName, name, code, sale }: { businessName: string; name: string; code: string; sale: number }) {
  return <div className="inventory-barcode-label">
    <strong>{businessName}</strong>
    {barcodeCodeSchema.safeParse(code).success && <BarcodeGraphic code={code} />}
    <span>{code}</span>
    <span>{name}</span>
    <span>SP: {formatINR(sale)}</span>
  </div>
}
