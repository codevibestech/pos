export const PARTY_REPORT_OPTIONS = [
  { id: 'outstanding', label: 'Partywise Outstanding' },
  { id: 'items', label: 'Item Report By Party' },
  { id: 'ageing', label: 'Receivable Ageing Report' },
] as const

export const PARTY_ITEM_REPORT_COLUMNS = ['Item Name', 'Item Code', 'Sales Quantity', 'Sales Amount', 'Purchase Quantity', 'Purchase Amount'] as const
