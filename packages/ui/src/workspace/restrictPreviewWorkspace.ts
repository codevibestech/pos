import type { WorkspaceUIAdapter } from './WorkspaceContext.ts';

/** Real sessions may inspect layouts; unconnected modules cannot manufacture results. */
export function restrictPreviewWorkspace(preview: WorkspaceUIAdapter): WorkspaceUIAdapter {
  const unavailable = () => { throw new Error('This module is not connected yet. No data was saved or exported.'); };
  return {
    ...preview, currentUser: null, account: null, saved: null, users: [], activities: [],
    billing: [], voucherLines: {}, parties: [], invoiceBankAccounts: [], invoicePaymentQrs: [],
    subscription: { name: 'Not connected', endsOn: '' },
    saveAccount: unavailable, save: unavailable, createBusiness: unavailable,
    saveInvoiceSettings: unavailable, createInvoiceBankAccount: unavailable,
    savePartyCategory: unavailable, deletePartyCategory: unavailable, savePartySettings: unavailable,
    createParty: unavailable, updateParty: unavailable, deleteParty: unavailable,
    deleteBusiness: unavailable, addUser: unavailable, updateUser: unavailable, deleteUser: unavailable,
    exportParties: unavailable, exportTally: unavailable, applyReferral: unavailable,
    closeFinancialYear: unavailable, upgradePlan: unavailable, downloadReceipt: unavailable,
  };
}
