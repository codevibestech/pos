/** Placeholder brand name — single definition, swap here when the real name lands. */
export const BRAND = 'Pos Billing'
export const PARTIES_PATH = '/app/home/parties'
export const BARCODE_PRINT_PATH = '/app/home/items/printing/barcode'
export const PARTY_OUTSTANDING_REPORT_PATH = '/app/reports/show?report_type=party%20wise%20outstanding&source=parties'
export const ITEM_PARTY_REPORT_PATH = '/app/reports/show?report_type=item%20report%20by%20party&source=parties'
export const AGEING_REPORT_PATH = '/app/reports/ageing-report'
export const PARTY_REPORT_PATHS = { outstanding: PARTY_OUTSTANDING_REPORT_PATH, items: ITEM_PARTY_REPORT_PATH, ageing: AGEING_REPORT_PATH } as const
