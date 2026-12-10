import { invoiceDraftLineSchema, previewInvoiceSchema, type PreviewInvoiceInput } from '@pos/contracts'
import { calcLine, parseExactScaledDecimal, primaryStockQuantity, resolveInvoiceCatalogueDefaults } from '@pos/domain'

import type { InventoryItem } from '../inventory/InventoryIntegration.ts'

export function estimatePurchaseLine(item: InventoryItem, draft: PreviewInvoiceInput['lines'][number]) {
  const line = invoiceDraftLineSchema.safeParse(draft)
  if (!line.success) return undefined
  try {
    const { values } = resolveInvoiceCatalogueDefaults(item, line.data, 'purchase')
    // The total is independent of the GST split. The server resolves the tax jurisdiction.
    const amounts = calcLine({ qtyMilli: line.data.qtyMilli, ...values }, 'intra')
    if (amounts.discountPaise > amounts.grossPaise || !Number.isSafeInteger(amounts.totalPaise)) return undefined
    return { ...amounts, ratePaise: values.ratePaise }
  } catch {
    return undefined
  }
}

export function invoiceDecimal(text: string, places: number, label: string): number {
  const value = parseExactScaledDecimal(text, places)
  if (value === null || value < 0) throw new Error(`${label}: enter a non-negative number with up to ${places} decimal places.`)
  return value
}

export function invoiceUnitIssue(quantity: string, conversion: number, allocatedPrimaryQuantity: number, label: string): string | undefined {
  const parsed = parseExactScaledDecimal(quantity, 3)
  try {
    if (parsed === null || primaryStockQuantity(parsed, conversion) !== allocatedPrimaryQuantity) return `${label}: selling-unit quantity must exactly match the selected primary-unit stock allocations.`
  } catch { return `${label}: enter a positive selling quantity with an exact primary-unit conversion.` }
  return undefined
}

/** Validate the complete transport draft before asking the server for a financial preview. */
export function validateInvoiceDraft(input: PreviewInvoiceInput, today: string): PreviewInvoiceInput {
  const parsed = previewInvoiceSchema.safeParse(input)
  if (!parsed.success) throw new Error(parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('\n'))
  if (parsed.data.date > today) throw new Error('Invoice date cannot be in the future.')
  if (parsed.data.dueDate && parsed.data.dueDate < parsed.data.date) throw new Error('Due date cannot precede the invoice date.')
  if (parsed.data.roundOff && parsed.data.manualRoundOffPaise !== undefined) throw new Error('Choose automatic or manual round off.')
  if (parsed.data.invoiceDiscount?.timing === 'before-tax' && parsed.data.lines.some(line => (line.discountPaise ?? 0) > 0)) throw new Error('Before-tax invoice discount cannot be combined with item discounts.')
  return parsed.data
}
