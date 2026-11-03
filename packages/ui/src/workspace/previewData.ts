import type { PartyRow, WorkspaceUser, ActivityRow } from './types.ts'
// Presentation fixtures only. Live balances must come from the transaction ledger.
export const DEMO_PARTIES: PartyRow[] = [
  { id: '1', name: 'Abc', phone: '9693568177', category: 'Retail', type: 'Customer', direction: 'collect', displayBalance: '115', balancePaise: 11500 },
  { id: '2', name: 'Amazing India', phone: '7857014852', category: 'Wholesale', type: 'Customer', direction: 'settled', displayBalance: '0', balancePaise: 0 },
  { id: '3', name: 'ardh sainik canteen', phone: '8792305932', category: 'Retail', type: 'Customer', direction: 'settled', displayBalance: '0', balancePaise: 0 },
  { id: '4', name: 'AZAD TRADERS', phone: '9661727707', category: 'Wholesale', type: 'Customer', direction: 'collect', displayBalance: '5,236', balancePaise: 523600 },
  { id: '5', name: 'bala ji', phone: '9031049558', category: 'Retail', type: 'Customer', direction: 'collect', displayBalance: '1,000', balancePaise: 100000 },
  { id: '6', name: 'Bala Ji', phone: '9199272749', category: 'Retail', type: 'Customer', direction: 'settled', displayBalance: '0', balancePaise: 0 },
  { id: '7', name: 'Gupta Distributors', phone: '9810012345', category: 'Wholesale', type: 'Supplier', direction: 'pay', displayBalance: '8,956', balancePaise: 895600 },
  { id: '8', name: 'Sharma Stores', phone: '9876543210', category: 'Retail', type: 'Customer', direction: 'collect', displayBalance: '26,436', balancePaise: 2643600 },
]
/** Presentation fixtures only. These labels do not grant API permissions. */
export const SAMPLE_USERS: WorkspaceUser[] = [
  { id: 'demo-partner-1', name: 'Aarav Sharma', phone: '••••••1234', roleLabel: 'Partner', status: 'Joined', admin: false },
  { id: 'demo-partner-2', name: 'Meera Patel', phone: '••••••5678', roleLabel: 'Partner', status: 'Joined', admin: false },
]

/** Sample subscription payments for UI verification; not real account billing. */
export const BILLING_PREVIEW = [
  { date: '24 Nov 2025', plan: 'Enterprise', reference: 'DEMO/25-26/71015', amountPaise: 1000100 },
  { date: '04 Jul 2025', plan: 'Enterprise', reference: 'DEMO/25-26/27194', amountPaise: 1353900 },
] as const

/** UI fixtures, with money in integer paise. No audit/API integration. */
export const SAMPLE_ACTIVITIES: ActivityRow[] = [
  { id: 'activity-8', at: '2026-10-10T11:17:00+05:30', kind: 'purchase', label: 'Created Purchase Invoices', party: 'Demo Supplies', reference: '#8', amountPaise: 250000, userId: 'demo-partner-2', actorName: 'Meera Patel' },
  { id: 'activity-7', at: '2026-10-10T11:15:00+05:30', kind: 'purchase', label: 'Created Purchase Invoices', party: 'Sample Traders', reference: '#7', amountPaise: 100000, userId: 'demo-partner-2', actorName: 'Meera Patel' },
  { id: 'activity-24', at: '2026-10-06T14:00:00+05:30', kind: 'sales', label: 'Created Sales Invoices', party: 'Cash Sale', reference: '#24', amountPaise: 8500, userId: 'demo-partner-2', actorName: 'Meera Patel' },
  { id: 'activity-23', at: '2026-10-06T13:58:00+05:30', kind: 'sales', label: 'Created Sales Invoices', party: 'Demo Retail', reference: '#23', amountPaise: 574500, userId: 'demo-partner-1', actorName: 'Aarav Sharma' },
]
export const PREVIEW_VOUCHER_LINES = {
  'activity-8': { item: 'Sample Product', qtyMilli: 5000, ratePaise: 50000, words: 'Two Thousand Five Hundred Rupees' },
  'activity-7': { item: 'Sample Product', qtyMilli: 1000, ratePaise: 100000, words: 'One Thousand Rupees' },
  'activity-24': { item: 'Sample Product', qtyMilli: 1000, ratePaise: 8500, words: 'Eighty Five Rupees' },
  'activity-23': { item: 'Sample Product', qtyMilli: 1000, ratePaise: 574500, words: 'Five Thousand Seven Hundred Forty Five Rupees' },
}
