import { BARCODE_PRINT_JOB_LIMIT, barcodePrintLayout, type BarcodePrintSettings } from '@pos/contracts'

export async function printBarcodes(entries: readonly { label: HTMLElement; count: number }[], settings: BarcodePrintSettings): Promise<void> {
  const total = entries.reduce((sum, entry) => sum + entry.count, 0)
  if (!total || total > BARCODE_PRINT_JOB_LIMIT || entries.some(entry => !Number.isSafeInteger(entry.count) || entry.count < 1)) {
    throw new Error('Invalid number of labels for this print job.')
  }
  const { width, height, label, columns, rows } = barcodePrintLayout(settings)
  const labelsPerPage = columns * rows
  const frame = document.createElement('iframe')
  frame.title = 'Barcode print document'
  frame.setAttribute('aria-hidden', 'true')
  frame.tabIndex = -1
  frame.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;border:0'
  frame.srcdoc = `<!doctype html><html><head><title>Print Barcode</title><style>
    @page { size: ${width}mm ${height}mm; margin: 0; }
    body { margin: 0; color: #000; background: #fff; }
    .barcode-page {
      display: grid; grid-template-columns: repeat(${columns}, ${label.width}mm);
      grid-auto-rows: ${label.height}mm; align-content: start;
      justify-content: ${settings.printer === 'a4' ? 'center' : 'space-between'};
      padding-top: ${settings.printer === 'a4' ? (height - rows * label.height) / 2 : (height - label.height) / 2}mm;
      box-sizing: border-box; width: ${width}mm; break-inside: avoid;
    }
    .barcode-page + .barcode-page { break-before: page; }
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
        if (!page || offset % labelsPerPage === 0) {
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
