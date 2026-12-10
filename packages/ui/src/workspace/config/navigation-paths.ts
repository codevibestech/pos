import { PAYMENT_IN_PATH, QUOTATIONS_PATH, SALES_INVOICES_PATH, SALES_RETURNS_PATH, WORKSPACE_PARTIES_PATH } from '@pos/contracts'

/**
 * Screens live at canonical routes (e.g. /app/home/vouchers/sales_invoice) while the navigation
 * menu is keyed by friendly paths (/app/sales/invoices). Map a real pathname to its menu path so
 * the active module, its sub-tabs and highlights work the same in every app.
 */
export function navigationPathname(pathname: string) {
  return pathname.replace(WORKSPACE_PARTIES_PATH, '/app/parties').replace('/app/home/items', '/app/items')
    .replace(SALES_INVOICES_PATH, '/app/sales/invoices').replace(QUOTATIONS_PATH, '/app/sales/quotations')
    .replace(PAYMENT_IN_PATH, '/app/sales/payment-in').replace(SALES_RETURNS_PATH, '/app/sales/returns')
}
