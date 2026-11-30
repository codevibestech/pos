import { previewInvoiceSchema, type PreviewInvoiceInput } from '@pos/contracts'
import { parseExactScaledDecimal, primaryStockQuantity } from '@pos/domain'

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
