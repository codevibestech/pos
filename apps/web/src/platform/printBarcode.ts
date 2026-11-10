import { BARCODE_PRINT_JOB_LIMIT, BARCODE_ROLL_PAGE } from '@pos/contracts'

export async function printBarcodes(entries: readonly { label: HTMLElement; count: number }[]): Promise<void> {
  const total = entries.reduce((sum, entry) => sum + entry.count, 0)
  if (!total || total > BARCODE_PRINT_JOB_LIMIT || entries.some(entry => !Number.isSafeInteger(entry.count) || entry.count < 1)) {
    throw new Error('Invalid number of labels for this print job.')
  }
  const { width, height, label } = BARCODE_ROLL_PAGE
  const frame = document.createElement('iframe')
  frame.title = 'Barcode print document'
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;border:0'
  frame.srcdoc = `<!doctype html><html><head><title>Print Barcode</title><style>
    @page { size: ${width}mm ${height}mm; margin: 0; }
    body { margin: 0; color: #000; background: #fff; }
    .barcode-page { display: grid; grid-template-columns: repeat(${label.columns}, ${label.width}mm); justify-content: space-between; align-items: center; width: ${width}mm; height: ${height}mm; break-inside: avoid; }
    .barcode-page:not(:last-child) { break-after: page; }
    .inventory-barcode-label { box-sizing: border-box; width: ${label.width}mm; height: ${label.height}mm; padding: 1.5mm; display: grid; align-content: center; gap: .4mm; text-align: center; font: 8pt system-ui, sans-serif; overflow: hidden; }
    strong, span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    svg { display: block; width: 100%; height: 7mm; }
  </style></head><body></body></html>`
  const loaded = new Promise<void>((resolve, reject) => {
    frame.addEventListener('load', () => resolve(), { once: true })
    frame.addEventListener('error', () => reject(new Error('Could not open the barcode print document.')), { once: true })
  })
  document.body.append(frame)
  try {
    await loaded
    const doc = frame.contentDocument
    const printWindow = frame.contentWindow
    if (!doc || !printWindow) throw new Error('Could not open the barcode print document.')
    let page: HTMLElement | undefined
    let offset = 0
    for (const entry of entries) {
      for (let copy = 0; copy < entry.count; copy++) {
        if (!page || offset % label.columns === 0) {
          page = doc.createElement('section')
          page.className = 'barcode-page'
          doc.body.append(page)
        }
        page.append(doc.importNode(entry.label, true))
        offset++
      }
    }
    printWindow.addEventListener('afterprint', () => frame.remove(), { once: true })
    printWindow.focus()
    printWindow.print()
  } catch (error) {
    frame.remove()
    throw error
  }
}
