export type UserRole = 'ADMIN' | 'SALESMAN' | 'STORE_MANAGER' | 'ACCOUNTANT'

export type Permission =
  | 'MANAGE_USERS'
  | 'MANAGE_PRODUCTS'
  | 'MANAGE_PARTIES'
  | 'CREATE_INVOICES'
  | 'VIEW_REPORTS'
  | 'MANAGE_SETTINGS'

export interface PermissionState {
  permissions: Permission[]
  isLoading: boolean
}

export interface UserProfile {
  id: string
  name: string
  email: string
  phone: string
  role: UserRole
  permissionState: PermissionState
}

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