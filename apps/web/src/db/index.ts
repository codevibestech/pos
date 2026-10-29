import Dexie, { type Table } from 'dexie'
import type { Invoice, Party, Product } from '../types'

export class MyBillBookDatabase extends Dexie {
  products!: Table<Product, string>
  parties!: Table<Party, string>
  pendingInvoices!: Table<Invoice, string>

  constructor() {
    super('myBillBook')
    this.version(1).stores({
      products: 'id,name,sku,barcode',
      parties: 'id,name,phone,gstin',
      pendingInvoices: 'id,invoiceNumber,syncStatus,date',
    })
  }
}

export const db = new MyBillBookDatabase()