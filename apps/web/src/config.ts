import { SALES_INVOICES_PATH } from '@pos/ui'

/** Placeholder brand name — single definition, swap here when the real name lands. */
export const BRAND = 'Pos Billing'
export const PARTIES_PATH = '/app/home/parties'
export const BARCODE_PRINT_PATH = '/app/home/items/printing/barcode'
export const DEMO_SALES_INVOICE_DETAIL_PATH = SALES_INVOICES_PATH + '/view/demo/:invoiceId'
export const REPORT_SHOW_PATH = '/app/reports/show'
export const PARTY_OUTSTANDING_REPORT_TYPE = 'party wise outstanding'
export const PARTY_OUTSTANDING_REPORT_PATH = REPORT_SHOW_PATH + '?report_type=' + encodeURIComponent(PARTY_OUTSTANDING_REPORT_TYPE) + '&source=parties'
export const ITEM_PARTY_REPORT_PATH = '/app/reports/show?report_type=item%20report%20by%20party&source=parties'
export const AGEING_REPORT_PATH = '/app/reports/ageing-report'
export const PARTY_REPORT_PATHS = { outstanding: PARTY_OUTSTANDING_REPORT_PATH, items: ITEM_PARTY_REPORT_PATH, ageing: AGEING_REPORT_PATH } as const
