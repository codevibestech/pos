import { useMemo, type ComponentProps } from 'react'
import { CREATE_SALES_INVOICE_PATH, SALES_INVOICES_PATH } from '@pos/ui'
import { ConnectedQuotationPage, quotationContact, quotationConversionHref, type QuotationWorkspace } from '@pos/ui/quotations'
import { useAuth } from '../auth/AuthProvider.tsx'
import { readBusiness, readSession, sessionController } from '../auth/session.ts'
import { registerInvoiceBrowser } from '../sales/invoiceDevice.ts'

/** Saved quotations over the API. The server numbers them in this browser's registered-device series. */
export default function SavedQuotations({ page }: Pick<ComponentProps<typeof ConnectedQuotationPage>, 'page'>) {
  const { context } = useAuth()
  const userId = context?.userId, businessId = context?.businessId, role = context?.role
  const workspace = useMemo<QuotationWorkspace | null>(() => {
    if (!userId || !businessId) return null
    const scope = { userId, businessId }
    const write = <T,>(run: Parameters<typeof sessionController.withBusiness<T>>[2]) => sessionController.withBusiness(userId, businessId, run)
    return {
      scope: userId + ':' + businessId,
      canWrite: role === 'owner',
      client: {
        list: input => readBusiness(scope, api => api.quotations.list(input)),
        get: id => readBusiness(scope, api => api.quotations.get(id)),
        create: input => write(api => api.quotations.create(input)),
        update: (id, input) => write(api => api.quotations.update(id, input)),
        cancel: (id, input) => write(api => api.quotations.cancel(id, input)),
        convert: (id, input) => write(api => api.quotations.convert(id, input)),
      },
      loadContacts: () => readBusiness(scope, async api => (await api.parties.list({ perPage: 100 })).parties
        .map(party => ({ id: party.id, name: party.name, phone: party.phone ?? '', address: '', shippingAddress: '', creditDays: 0 }))),
      loadContact: id => readBusiness(scope, async api => quotationContact((await api.parties.get(id)).party)),
      loadCatalog: () => readBusiness(scope, async api => ({
        items: (await api.inventory.listItems()).items, categories: (await api.items.categories()).categories,
      })),
      accounts: {
        scope: userId + ':' + businessId,
        list: () => readBusiness(scope, async api => (await api.bankAccounts.list()).bankAccounts),
        loadQr: id => readBusiness(scope, async api => (await api.bankAccounts.paymentQr(id)).paymentQr),
      },
      prepareCreate: async () => {
        const saved = readSession()
        if (!saved?.deviceId || saved.businessId !== businessId) await registerInvoiceBrowser(userId, businessId)
      },
      convertHref: quote => quotationConversionHref(CREATE_SALES_INVOICE_PATH, quote),
      invoiceHref: id => SALES_INVOICES_PATH + '/view/' + id,
    }
  }, [userId, businessId, role])
  return workspace && <ConnectedQuotationPage key={workspace.scope} page={page} workspace={workspace} />
}
