import { z } from 'zod'

export const BARCODE_LABEL_SIZES = [
  { id: '50x25', width: 50, height: 25, columns: 2 },
  { id: '38x25', width: 38, height: 25, columns: 2 },
  { id: '100x50', width: 100, height: 50, columns: 1 },
] as const

export const BARCODE_A4_LABEL_SIZES = [
  { id: '52x25', width: 52, height: 25 },
  { id: '42x23', width: 42, height: 23 },
  { id: '64x38', width: 64, height: 38 },
  { id: '70x37', width: 70, height: 37 },
] as const

export const BARCODE_ROLL_PAGE = { width: 101.6, height: 25.4, label: BARCODE_LABEL_SIZES[0] } as const
export const BARCODE_PRINT_JOB_LIMIT = 500

export const BARCODE_PREVIEW_FIELDS = [
  { id: 'businessName', label: 'Business Name' },
  { id: 'itemCode', label: 'Item Code' },
  { id: 'itemName', label: 'Item Name' },
  { id: 'sellingPrice', label: 'Selling Price' },
] as const

export const BARCODE_PREVIEW_FONT_MIN = 8
export const BARCODE_PREVIEW_FONT_MAX = 32
export const barcodePreviewPrinterSchema = z.enum(['a4', 'label'])
export const barcodeCodeSchema = z.string().min(1).max(100).refine(code => !/[^ -~]/.test(code), 'Use printable ASCII characters for a barcode.')
export const barcodePreviewSizeSchema = z.enum(['50x25', '38x25', '100x50'])
export const barcodePreviewStyleSchema = z.object({
  visible: z.boolean(), bold: z.boolean(),
  size: z.number().int().min(BARCODE_PREVIEW_FONT_MIN).max(BARCODE_PREVIEW_FONT_MAX),
})

export const BARCODE_FIELD_LIMIT = 6
export const barcodeA4SizeSchema = z.enum(['52x25', '42x23', '64x38', '70x37'])
export const barcodePrintSettingsSchema = z.object({
  printer: barcodePreviewPrinterSchema,
  size: barcodePreviewSizeSchema,
  a4Size: barcodeA4SizeSchema,
  fields: z.object({
    businessName: barcodePreviewStyleSchema,
    itemCode: barcodePreviewStyleSchema,
    itemName: barcodePreviewStyleSchema,
    sellingPrice: barcodePreviewStyleSchema,
  }),
  customFields: z.record(z.string().uuid(), barcodePreviewStyleSchema),
}).refine(settings => [...Object.values(settings.fields), ...Object.values(settings.customFields)]
  .filter(field => field.visible).length <= BARCODE_FIELD_LIMIT, 'Select up to six fields.')

export type BarcodePrintSettings = z.infer<typeof barcodePrintSettingsSchema>

export function defaultBarcodePrintSettings(): BarcodePrintSettings {
  const style = { visible: true, size: 22, bold: false }
  return {
    printer: 'label', size: '50x25', a4Size: '52x25', customFields: {},
    fields: {
      businessName: { ...style, bold: true }, itemCode: { ...style },
      itemName: { ...style }, sellingPrice: { ...style },
    },
  }
}

const previousSettingsSchema = z.object({
  printer: barcodePreviewPrinterSchema,
  size: barcodePreviewSizeSchema,
  fields: z.array(z.object({
    key: z.enum(['businessName', 'itemCode', 'itemName', 'sellingPrice', 'custom']),
    id: z.string().uuid().optional(),
    fontSize: z.number().int().min(6).max(10),
    bold: z.boolean(),
  })).max(BARCODE_FIELD_LIMIT),
})

export function migrateBarcodePrintSettings(value: unknown): BarcodePrintSettings | undefined {
  const parsed = previousSettingsSchema.safeParse(value)
  if (!parsed.success) return undefined

  const { printer, size, fields } = parsed.data
  const settings = defaultBarcodePrintSettings()
  const closestA4Size = { '50x25': '52x25', '38x25': '42x23', '100x50': '70x37' } as const
  settings.printer = printer
  settings.size = size
  settings.a4Size = closestA4Size[size]
  for (const style of Object.values(settings.fields)) style.visible = false
  for (const field of fields) {
    const style = { visible: true, bold: field.bold, size: Math.round(field.fontSize * 22 / 8) }
    if (field.key !== 'custom') settings.fields[field.key] = style
    else if (field.id) settings.customFields[field.id] = style
  }
  return settings
}

export function barcodePrintLayout(settings: Pick<BarcodePrintSettings, 'printer' | 'size' | 'a4Size'>) {
  if (settings.printer === 'a4') {
    const label = BARCODE_A4_LABEL_SIZES.find(row => row.id === settings.a4Size) ?? BARCODE_A4_LABEL_SIZES[0]
    return { label, width: 210, height: 297, columns: Math.floor(210 / label.width), rows: Math.floor(297 / label.height) }
  }
  const label = BARCODE_LABEL_SIZES.find(row => row.id === settings.size) ?? BARCODE_LABEL_SIZES[0]
  const width = label.id === '50x25' ? BARCODE_ROLL_PAGE.width : label.width * label.columns + 2 * (label.columns - 1)
  const height = label.id === '50x25' ? BARCODE_ROLL_PAGE.height : label.height
  return { label, width, height, columns: label.columns, rows: 1 }
}
