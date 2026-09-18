import type { DiscountType, Invoice, LineItem } from '../types'

export type TaxMode = 'INCLUSIVE' | 'EXCLUSIVE'
export type SupplyType = 'INTRA_STATE' | 'INTER_STATE'

export interface LineItemInput {
  itemId: string
  name: string
  quantity: number
  unitPrice: number
  discount: number
  discountType: DiscountType
  gstRate: number
}

export interface CalculatedLineItem extends LineItem {
  taxableAmount: number
  grossAmount: number
  discountedAmount: number
}

export interface TaxSummary {
  cgst: number
  sgst: number
  igst: number
  totalTax: number
}

export interface InvoiceTotals extends TaxSummary {
  subtotal: number
  totalDiscount: number
  grandTotal: number
  lineItems: CalculatedLineItem[]
}

export const roundCurrency = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100

export function calculateDiscount(amount: number, discount: number, discountType: DiscountType): number {
  const discountAmount = discountType === 'PERCENTAGE' ? amount * (discount / 100) : discount
  return roundCurrency(Math.min(Math.max(discountAmount, 0), amount))
}

export function calculateLineItemTotals(
  item: LineItemInput,
  taxMode: TaxMode,
  supplyType: SupplyType,
): CalculatedLineItem {
  const grossAmount = roundCurrency(item.quantity * item.unitPrice)
  const discountAmount = calculateDiscount(grossAmount, item.discount, item.discountType)
  const discountedAmount = roundCurrency(grossAmount - discountAmount)
  const taxMultiplier = 1 + item.gstRate / 100
  const taxableAmount = roundCurrency(taxMode === 'INCLUSIVE' ? discountedAmount / taxMultiplier : discountedAmount)
  const totalTax = roundCurrency(
    taxMode === 'INCLUSIVE' ? discountedAmount - taxableAmount : taxableAmount * (item.gstRate / 100),
  )
  const cgstAmount = supplyType === 'INTRA_STATE' ? roundCurrency(totalTax / 2) : 0
  const sgstAmount = supplyType === 'INTRA_STATE' ? roundCurrency(totalTax - cgstAmount) : 0
  const igstAmount = supplyType === 'INTER_STATE' ? totalTax : 0

  return {
    ...item,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount: roundCurrency(taxableAmount + totalTax),
    taxableAmount,
    grossAmount,
    discountedAmount,
  }
}

export function calculateInvoiceTotals(
  items: LineItemInput[],
  taxMode: TaxMode,
  supplyType: SupplyType,
): InvoiceTotals {
  const lineItems = items.map((item) => calculateLineItemTotals(item, taxMode, supplyType))
  const subtotal = roundCurrency(lineItems.reduce((sum, item) => sum + item.taxableAmount, 0))
  const totalDiscount = roundCurrency(
    lineItems.reduce((sum, item) => sum + item.grossAmount - item.discountedAmount, 0),
  )
  const cgst = roundCurrency(lineItems.reduce((sum, item) => sum + item.cgstAmount, 0))
  const sgst = roundCurrency(lineItems.reduce((sum, item) => sum + item.sgstAmount, 0))
  const igst = roundCurrency(lineItems.reduce((sum, item) => sum + item.igstAmount, 0))
  const totalTax = roundCurrency(cgst + sgst + igst)

  return {
    lineItems,
    subtotal,
    totalDiscount,
    cgst,
    sgst,
    igst,
    totalTax,
    grandTotal: roundCurrency(subtotal + totalTax),
  }
}

export function calculateInvoiceFromModel(
  invoice: Invoice,
  taxMode: TaxMode,
  supplyType: SupplyType,
): InvoiceTotals {
  return calculateInvoiceTotals(invoice.lineItems, taxMode, supplyType)
}