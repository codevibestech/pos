import { z } from 'zod'

export const BARCODE_LABEL_SIZES = [
  { id: '50x25', width: 50, height: 25, columns: 2 },
  { id: '38x25', width: 38, height: 25, columns: 2 },
  { id: '100x50', width: 100, height: 50, columns: 1 },
] as const

export const BARCODE_A4_LABEL_SIZES = [
  { id: '52x25', width: 52, height: 25, perSheet: 48 },
  { id: '42x23', width: 42, height: 23, perSheet: 65 },
  { id: '64x38', width: 64, height: 38, perSheet: 21 },
  { id: '70x37', width: 70, height: 37, perSheet: 24 },
] as const

export const BARCODE_ROLL_PAGE = { width: 101.6, height: 25.4, label: BARCODE_LABEL_SIZES[0] } as const
export const BARCODE_PRINT_JOB_LIMIT = 500

export const BARCODE_PREVIEW_FIELDS = [
  { id: 'businessName', label: 'Business Name' },
  { id: 'itemCode', label: 'Item Code' },
  { id: 'itemName', label: 'Item Name' },
  { id: 'mrp', label: 'MRP' },
  { id: 'sellingPrice', label: 'Selling Price' },
] as const

export const BARCODE_PREVIEW_FONT_MIN = 8
export const BARCODE_PREVIEW_FONT_MAX = 32
export const barcodePreviewPrinterSchema = z.enum(['a4', 'label'])
export const barcodeCodeSchema = z.string().min(1).max(100).regex(/^[ -~]+$/, 'Use printable ASCII characters for a barcode.')
export const barcodePreviewSizeSchema = z.enum(['50x25', '38x25', '100x50'])
export const barcodePreviewStyleSchema = z.object({
  visible: z.boolean(), bold: z.boolean(),
  size: z.number().int().min(BARCODE_PREVIEW_FONT_MIN).max(BARCODE_PREVIEW_FONT_MAX),
})
