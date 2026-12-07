import { createPartySchema, setPartyBankDetailsSchema, type PartyAddressDraft, type PartyProfile, type PartyBankDetails, type PartyPreviewDraft } from '@pos/contracts'
import { formatScaledInteger, parseScaledDecimal } from '@pos/domain'

const text = (value: string) => value.trim() || null
const amount = (paise: number) => formatScaledInteger(paise, 2)

export function emptyPartyAddress(): PartyAddressDraft {
  return { address: '', pincode: '', state: '', city: '' };
}

export function formatPartyAddress(value: PartyAddressDraft) {
  return [value.address, value.city, value.state, value.pincode].filter(Boolean).join(', ');
}

export function partyCreditPeriodDays(draft: Pick<PartyPreviewDraft, 'creditPeriod' | 'creditUnit'>) {
  if (draft.creditUnit === 'months') throw new Error('Months conversion is pending backend clarification. Choose Days or Weeks.');
  return Number(draft.creditPeriod) * (draft.creditUnit === 'weeks' ? 7 : 1);
}

/** UI state keeps API address and definition identities; balances are never inferred. */
export function partyForm(profile: PartyProfile, category: string, bank: PartyBankDetails | null): PartyPreviewDraft {
  return {
    name: profile.name, type: profile.type === 'customer' ? 'Customer' : 'Supplier', category,
    phone: profile.phone ?? '', email: profile.email ?? '', gstin: profile.gstin ?? '', pan: profile.pan ?? '',
    openingBalance: amount(Math.abs(profile.openingEntry?.amountPaise ?? 0)), openingDirection: (profile.openingEntry?.amountPaise ?? 0) < 0 ? 'pay' : 'collect',
    openingAsOfDate: profile.openingEntry?.asOfDate ?? '',
    billing: { address: profile.address ?? '', state: profile.stateCode === null ? '' : String(profile.stateCode), city: profile.city ?? '', pincode: profile.pincode ?? '' },
    shipping: profile.shipping.addresses.map(row => ({ id: row.id, name: row.name, address: row.address, state: row.stateCode === null ? '' : String(row.stateCode), city: row.city ?? '', pincode: row.pincode ?? '', isDefault: row.id === profile.shipping.defaultAddressId })),
    creditPeriod: String(profile.creditPeriodDays), creditUnit: 'days', creditLimit: profile.creditLimitPaise === null ? '' : amount(profile.creditLimitPaise),
    contactName: profile.contactName ?? '', dateOfBirth: profile.dateOfBirth ?? '', customValues: Object.fromEntries(profile.customValues.map(row => [row.fieldId, row.value])),
    bankNumber: bank?.accountNumber ?? '', bankConfirm: bank?.accountNumber ?? '', ifsc: bank?.ifsc ?? '', accountHolder: bank?.accountHolderName ?? '', bankName: bank?.bankName ?? '', branchName: bank?.branchName ?? '', upi: bank?.upiId ?? '',
  }
}

export function partyFormInput(draft: PartyPreviewDraft, categoryId: string | null, id: string, mutationId: string, openingId?: string) {
  const creditPeriodDays = partyCreditPeriodDays(draft);
  const limit = draft.creditLimit === '' ? null : parseScaledDecimal(draft.creditLimit, 2);
  if (draft.creditLimit !== '' && limit === null) throw new Error('Enter a valid credit limit.');
  const shipping = draft.shipping.map(row => {
    if (!row.id) throw new Error('Shipping address identity is missing. Reopen the address editor.');
    return { id: row.id, name: row.name, address: row.address, stateCode: row.state === '' ? null : Number(row.state), city: text(row.city), pincode: text(row.pincode) };
  });
  const defaults = draft.shipping.filter(row => row.isDefault);
  if (shipping.length && defaults.length !== 1) throw new Error('Choose one default shipping address.');
  const openingPaise = openingId ? parseScaledDecimal(draft.openingBalance, 2) : 0;
  if (openingPaise === null || openingPaise < 0) throw new Error('Enter a valid opening balance.');
  return createPartySchema.parse({
    id, mutationId, name: draft.name, type: draft.type === 'Customer' ? 'customer' : 'supplier', categoryId,
    phone: text(draft.phone), email: text(draft.email), gstin: text(draft.gstin), pan: text(draft.pan),
    address: text(draft.billing.address), stateCode: draft.billing.state === '' ? null : Number(draft.billing.state), city: text(draft.billing.city), pincode: text(draft.billing.pincode),
    contactName: text(draft.contactName), dateOfBirth: text(draft.dateOfBirth), creditPeriodDays, creditLimitPaise: limit,
    shipping: { addresses: shipping, defaultAddressId: defaults[0]?.id ?? null },
    customValues: Object.entries(draft.customValues).filter(([, value]) => value.trim()).map(([fieldId, value]) => ({ fieldId, value })),
    ...(openingId && openingPaise ? { openingEntry: {
      id: openingId, amountPaise: draft.openingDirection === 'pay' ? -openingPaise : openingPaise,
      asOfDate: draft.openingAsOfDate,
    } } : {}),
  });
}

export function partyFormBank(draft: PartyPreviewDraft) {
  const any = [draft.bankNumber, draft.bankConfirm, draft.ifsc, draft.accountHolder, draft.bankName, draft.branchName, draft.upi].some(value => value.trim());
  return setPartyBankDetailsSchema.shape.details.parse(any ? { accountNumber: draft.bankNumber, confirmAccountNumber: draft.bankConfirm, ifsc: text(draft.ifsc), accountHolderName: text(draft.accountHolder), bankName: text(draft.bankName), branchName: text(draft.branchName), upiId: text(draft.upi) } : null);
}
