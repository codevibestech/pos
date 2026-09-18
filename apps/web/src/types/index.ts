// UserRole, Permission, PermissionState and UserProfile moved to @pos/ui —
// they're consumed by the shared appStore/auth components, not by web alone.
// Import them from '@pos/ui' rather than re-declaring a variant here.

export interface Product {
  id: string
  name: string
  sku: string
  barcode: string
  purchasePrice: number
  sellingPrice: number
  gstPercentage: number
  stockQuantity: number
  unit: string
  category: string
}

export interface Address {
  addressLine1: string
  addressLine2?: string
  city: string
  state: string
  postalCode: string
  country: string
}

export type PartyType = 'CUSTOMER' | 'SUPPLIER'

export interface Party {
  id: string
  name: string
  phone: string
  gstin: string
  billingAddress: Address
  shippingAddress: Address
  balance: number
  partyType: PartyType
}

export type DiscountType = 'PERCENTAGE' | 'FLAT'

export interface LineItem {
  itemId: string
  name: string
  quantity: number
  unitPrice: number
  discount: number
  discountType: DiscountType
  gstRate: number
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  totalAmount: number
}

export type PaymentStatus = 'PAID' | 'UNPAID' | 'PARTIAL'
export type PaymentMethod = 'CASH' | 'CARD' | 'UPI' | 'BANK_TRANSFER' | 'CREDIT'
export type SyncStatus = 'SYNCED' | 'PENDING_SYNC'

export interface Invoice {
  id: string
  invoiceNumber: string
  partyId: string
  date: string
  dueDate: string
  lineItems: LineItem[]
  subtotal: number
  totalTax: number
  totalDiscount: number
  grandTotal: number
  paymentStatus: PaymentStatus
  paymentMethod: PaymentMethod
  stateOfSupply: string
  syncStatus: SyncStatus
}