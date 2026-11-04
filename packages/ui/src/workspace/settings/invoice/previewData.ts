import { calcInvoice, formatINR, formatQty, sumPaise } from '@pos/domain'

const sampleLines = [
  { name: 'Everyday notebook', description: 'A5 · ruled · recycled paper', hsn: '4820', unit: 'PCS', qtyMilli: 2000, ratePaise: 12500, gstRateBp: 1800, discountBp: 1000 },
  { name: 'Desk organiser', description: 'Natural wood finish', hsn: '4420', unit: 'PCS', qtyMilli: 1000, ratePaise: 45000, gstRateBp: 1800 },
  { name: 'Paper clips', description: 'Box of 100', hsn: '8305', unit: 'BOX', qtyMilli: 1000, ratePaise: 7500, gstRateBp: 1800 },
]
export const sampleInvoiceTotals = calcInvoice(sampleLines, 'intra', { roundOff: false })
// Supplied sample document text, not a second number-to-words implementation.
export const sampleAmountWords = 'Eight Hundred Eighty Five Rupees Only'
export const sampleItemRows = sampleLines.map((line, index) => {
  const amounts = sampleInvoiceTotals.lines[index]!
  return { serial: String(index + 1), name: line.name, description: line.description, hsn: line.hsn,
    qty: `${formatQty(line.qtyMilli)} ${line.unit}`, rate: formatINR(line.ratePaise), discount: formatINR(amounts.discountPaise),
    tax: formatINR(sumPaise([amounts.cgstPaise, amounts.sgstPaise])), total: formatINR(amounts.totalPaise),
    batch: `LOT-0${index + 1}`, expiry: '03 Nov 2028', manufactured: '03 Nov 2026', free: `0 ${line.unit}`, alternate: 'Not supplied' }
})
export const samplePriceHistory = [12500, 12000, 12500, 11500, 11000].map((price, index) => ({
  reference: `DEMO-${105 - index}`, date: ['30 Oct 2026', '24 Oct 2026', '18 Oct 2026', '10 Oct 2026', '02 Oct 2026'][index]!, price: formatINR(price),
}))
