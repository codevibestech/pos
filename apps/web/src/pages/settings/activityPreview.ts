/** UI fixtures, with money in integer paise. No audit/API integration. */
export const SAMPLE_ACTIVITIES = [
  { id: 'activity-8', at: '2026-10-10T11:17:00+05:30', kind: 'purchase', label: 'Created Purchase Invoices', party: 'Demo Supplies', reference: '#8', amountPaise: 250000, userId: 'demo-partner-2', actorName: 'Meera Patel' },
  { id: 'activity-7', at: '2026-10-10T11:15:00+05:30', kind: 'purchase', label: 'Created Purchase Invoices', party: 'Sample Traders', reference: '#7', amountPaise: 100000, userId: 'demo-partner-2', actorName: 'Meera Patel' },
  { id: 'activity-24', at: '2026-10-06T14:00:00+05:30', kind: 'sales', label: 'Created Sales Invoices', party: 'Cash Sale', reference: '#24', amountPaise: 8500, userId: 'demo-partner-2', actorName: 'Meera Patel' },
  { id: 'activity-23', at: '2026-10-06T13:58:00+05:30', kind: 'sales', label: 'Created Sales Invoices', party: 'Demo Retail', reference: '#23', amountPaise: 574500, userId: 'demo-partner-1', actorName: 'Aarav Sharma' },
]
