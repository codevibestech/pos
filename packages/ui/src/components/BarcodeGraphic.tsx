import { useMemo } from 'react'
import JsBarcode from 'jsbarcode'

export function BarcodeGraphic({ code }: { code: string }) {
  const pattern = useMemo(() => {
    const output: { encodings?: { data: string }[] } = {}
    try {
      JsBarcode(output, code, { format: 'CODE128' })
      return output.encodings?.map(row => row.data).join('') ?? ''
    } catch {
      return ''
    }
  }, [code])
  if (!pattern) return null
  const quietZone = 10
  return <svg role="img" aria-label={`Barcode for ${code}`} viewBox={`0 0 ${pattern.length + quietZone * 2} 44`} width="100%" height="44" preserveAspectRatio="none">
    <rect width="100%" height="100%" fill="white" />
    <path d={Array.from(pattern, (bit, index) => bit === '1' ? `M${quietZone + index} 0h1v44h-1z` : '').join('')} fill="black" shapeRendering="crispEdges" />
  </svg>
}
