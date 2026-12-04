/** Display-only transcription of supplied reference screenshots. Never use for authorization. */
export const PREVIEW_USER_ROLE_OPTIONS = [
  { id: 'Salesman (With edit access)', label: 'Salesman (With edit access)' },
  { id: 'Salesman (Without edit access)', label: 'Salesman (Without edit access)' },
  { id: 'Delivery Boy', label: 'Delivery Boy' },
  { id: 'Stock Manager', label: 'Stock Manager' },
  { id: 'Partner', label: 'Partner' },
] as const;
export const PREVIEW_ACCOUNTANT_ROLE = { id: 'Accountant', label: 'Accountant / Advocate' } as const;
export const REFERENCE_ROLE_COLUMNS = ['Salesman', 'Delivery Boy', 'Stock Manager', 'Partner', 'Admin', 'Accountant / Advocate'] as const;
type ReferenceCells = readonly [string, string, string, string, string, string];
type ReferenceGroup = { feature: string; detail?: string; rows: readonly { permission: string; cells: ReferenceCells }[] };
const row = (permission: string, cells: ReferenceCells) => ({ permission, cells });
const all: ReferenceCells = ['YES', 'YES', 'YES', 'YES', 'YES', 'YES'];
const leaders: ReferenceCells = ['NO', 'NO', 'NO', 'YES', 'YES', 'YES'];
const admin: ReferenceCells = ['NO', 'NO', 'NO', 'NO', 'YES', 'NO'];
const stock: ReferenceCells = ['NO', 'NO', 'YES', 'YES', 'YES', 'YES'];
const reminders: ReferenceCells = ['NO', 'NO', 'NO', 'YES', 'YES', 'NO'];
export const REFERENCE_ROLE_MATRIX: readonly ReferenceGroup[] = [
  { feature: 'Sales Vouchers', detail: '(Sales, Quotation, Proforma, Payment In, Credit Note, Delivery Chalan, Online Store)', rows: [
    row('Create (includes edit of item details)', ['YES','Only Payment','NO','YES','YES','YES']), row('Edit', ['Y/N','NO','NO','YES','YES','YES']), row('View', all), row('Delete', leaders),
  ] },
  { feature: 'Purchase Vouchers', detail: '(Purchase, Payment Out, Purchase Order, Debit Note)', rows: [row('Create (includes edit of item details)', stock), row('Edit', stock), row('View', stock), row('Delete', leaders)] },
  { feature: 'Expense', rows: [row('Create, Edit & View', ['Y/N','YES','YES','YES','YES','YES']), row('Delete', leaders)] },
  { feature: 'Stock Adjustment', rows: [row('Create', stock)] },
  { feature: 'Items', rows: [row('Create', stock), row('Edit', stock), row('View', ['YES','NO','YES','YES','YES','YES']), row('Delete', leaders), row('Share Images', ['YES','NO','YES','YES','YES','YES']), row('Category (View)', ['YES','NO','YES','YES','YES','YES']), row('Category (Create, Edit, Delete)', stock)] },
  { feature: 'Online Store', rows: [row('Create', ['NO','NO','NO','NO','YES','YES'])] },
  { feature: 'Customers', rows: [row('Edit', ['YES','NO','NO','YES','YES','YES']), row('View', ['YES','YES','NO','YES','YES','YES']), row('Delete', leaders)] },
  { feature: 'Suppliers', rows: [row('Create', stock), row('Edit', stock), row('View', stock), row('Delete', leaders)] },
  { feature: 'Reports', rows: [row('Transaction', leaders), row('Item', stock), row('Party', ['Party Statement','Party Statement','Party Statement','YES','YES','YES']), row('P&L', leaders), row('Expenses', leaders)] },
  { feature: 'Company Settings', rows: [row('Invoice Settings', admin), row('Item Settings', admin), row('Store Settings', admin), row('Company Settings', admin), row('Account/Profile Settings', all), row('UPI Payment Link', admin), row('Delete Data', admin), row('Subscription Plan', admin)] },
  { feature: 'Manage users', rows: [row('Edit User', admin), row('Add User', admin), row('Remove User', admin), row('Change User Role', admin)] },
  { feature: 'App Settings', rows: [row('Security and Backup Settings', ['YES','YES','YES','YES','YES','NO']), row('Change Language', ['YES','YES','YES','YES','YES','NO'])] },
  { feature: 'Reminders', rows: [row('Low Stock', reminders), row("Yesterday’s Sales Summary", reminders), row('Due', reminders), row('Overdue', reminders), row('WhatsApp Reminder for Collection', reminders), row('Online Store order notification (WhatsApp + SMS)', reminders), row('Automatic SMS', admin), row('Outstanding Payment', admin)] },
  { feature: 'Bulk Item Upload', rows: [row('All (Create, Delete, Edit & View)', stock)] },
  { feature: 'Vyapar Data Import', rows: [row('', leaders)] },
  { feature: 'Rating', rows: [row('', all)] },
  { feature: 'Referral', rows: [row('', all)] },
  { feature: 'Conflict Resolution', rows: [row('', leaders)] },
  { feature: 'Cash & Bank', rows: [row('Transfer', leaders), row('Add/Reduce Money', leaders), row('Edit Bank Acc', admin), row('Download Statement', leaders), row('View Transactions', leaders), row('Add New Acc', admin)] },
  { feature: 'SAM', rows: [row('Add Staff', leaders), row('Attendance Settings', leaders), row('Mark Payment', leaders), row('View Payroll Details', leaders), row('Download Salary slips', leaders)] },
  { feature: 'E-Invoicing', rows: [row('Generate E-invoice', ['No (Without Edit Access)','NO','NO','YES','YES','YES']), row('Download', ['No (Without Edit Access)','NO','NO','YES','YES','YES']), row('Cancel', ['NO','NO','NO','YES','YES','NO'])] },
  { feature: 'SMS Marketing', rows: [row('Create & send Campaign', ['No (asks to upgrade)','NO','No (asks to upgrade)','No (asks to upgrade)','YES','Yes but no party names are visible'])] },
  { feature: 'Send Manual Reminders', rows: [row('Send Payment Reminder', ['YES','NO','NO','YES','YES','NO'])] },
];
