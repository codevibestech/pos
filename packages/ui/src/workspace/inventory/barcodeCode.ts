import { uuidv7 } from 'uuidv7'

export function generateItemBarcodeCode() {
  return 'SKU-' + uuidv7().slice(-12).toUpperCase()
}
