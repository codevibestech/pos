import type { AccountContext } from '@pos/contracts'
import type { createApiClient } from './index.ts'

type Parties = ReturnType<typeof createApiClient>['parties']

// Explicit workspace operations. Financial reports use a separate integration.
const select = {
  list: (parties: Parties) => parties.list,
  summary: (parties: Parties) => parties.summary,
  get: (parties: Parties) => parties.get,
  balance: (parties: Parties) => parties.balance,
  create: (parties: Parties) => parties.create,
  patch: (parties: Parties) => parties.patch,
  createOpeningEntry: (parties: Parties) => parties.createOpeningEntry,
  archive: (parties: Parties) => parties.archive,
  restore: (parties: Parties) => parties.restore,
  bankDetails: (parties: Parties) => parties.bankDetails,
  setBankDetails: (parties: Parties) => parties.setBankDetails,
  listCategories: (parties: Parties) => parties.categories.list,
  createCategory: (parties: Parties) => parties.categories.create,
  renameCategory: (parties: Parties) => parties.categories.rename,
  archiveCategory: (parties: Parties) => parties.categories.archive,
  listFields: (parties: Parties) => parties.customFields.list,
  createField: (parties: Parties) => parties.customFields.create,
  renameField: (parties: Parties) => parties.customFields.rename,
  archiveField: (parties: Parties) => parties.customFields.archive,
}

export type PartyWorkspaceOperation = keyof typeof select
export type PartyWorkspaceApi = { [K in PartyWorkspaceOperation]: ReturnType<typeof select[K]> }
export type PartyWorkspaceScope = Pick<AccountContext, 'userId'> & { businessId: NonNullable<AccountContext['businessId']> }
export type PartyWorkspaceRunner = <T>(
  scope: PartyWorkspaceScope, work: (api: PartyWorkspaceApi) => Promise<T>,
) => Promise<T>

function mapOperations(bind: (name: PartyWorkspaceOperation) => PartyWorkspaceApi[PartyWorkspaceOperation] | ((...args: unknown[]) => Promise<unknown>)): PartyWorkspaceApi {
  const names = Object.keys(select) as PartyWorkspaceOperation[]
  return Object.fromEntries(names.map(name => [name, bind(name)])) as PartyWorkspaceApi
}

export function partyWorkspaceOperations(parties: Parties): PartyWorkspaceApi {
  return mapOperations(name => select[name](parties))
}

/** The platform forwards only named workspace operations and their arguments. */
export function createPartyWorkspaceClient(
  request: (name: PartyWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): PartyWorkspaceApi {
  return mapOperations(name => (...args: unknown[]) => request(name, args))
}
