/** Presentation reference only. Action shortcuts are not wired to navigation yet. */
export const BUSINESS_SHORTCUT_GROUPS = [
  { title: 'AI', items: [
    { label: 'Search', keys: ['Ctrl', 'K'] },
    { label: 'Assistant', keys: ['Ctrl', 'I'] },
  ] },
  { title: 'Create', items: [
    { label: 'Sales Invoice', keys: ['Alt', 'S'] },
    { label: 'POS Billing', keys: ['Alt', 'B'] },
    { label: 'Purchase Invoice', keys: ['Alt', 'P'] },
    { label: 'Payment In', keys: ['Alt', 'I'] },
    { label: 'Payment Out', keys: ['Alt', 'O'] },
    { label: 'Sales Return', keys: ['Alt', 'C'] },
    { label: 'Purchase Return', keys: ['Alt', 'R'] },
    { label: 'Quotation', keys: ['Alt', 'Q'] },
    { label: 'Expense', keys: ['Alt', 'E'] },
    { label: 'Party', keys: ['Alt', 'Y'] },
    { label: 'Item', keys: ['Alt', 'M'] },
  ] },
  { title: 'Customer Support', items: [
    { label: 'Chat Support', keys: ['Alt', 'H'] },
  ] },
] as const
