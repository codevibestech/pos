import JsBarcode from 'jsbarcode'
import { barcodeCodeSchema } from '@pos/contracts'

export function barcodePattern(code: string) {
  if (!barcodeCodeSchema.safeParse(code).success) return ''
  const output: { encodings?: { data: string }[] } = {}
  try {
    JsBarcode(output, code, { format: 'CODE128' })
    return output.encodings?.map(row => row.data).join('') ?? ''
  } catch {
    return ''
  }
}

const quietZone = 10
export function barcodeModules(pattern: string) {
  return pattern.length + quietZone * 2
}

export function BarcodeGraphic({ code, pattern, width, height }: {
  code: string
  pattern: string
  width: string
  height: string
}) {
  return <svg role="img" aria-label={`Barcode for ${code}`} viewBox={`0 0 ${barcodeModules(pattern)} 44`}
    preserveAspectRatio="none" style={{ width, height, flexShrink: 0 }}>
    <rect width="100%" height="100%" fill="white" />
    <path d={Array.from(pattern, (bit, index) => bit === '1' ? `M${quietZone + index} 0h1v44h-1z` : '').join('')} fill="black" shapeRendering="crispEdges" />
  </svg>
}
