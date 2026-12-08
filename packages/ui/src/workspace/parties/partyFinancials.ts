import type { createApiClient } from '@pos/api-client'
import { useQuery } from '@tanstack/react-query'
import { workspaceReadPolicy } from '../readPolicy.ts'

type Api = ReturnType<typeof createApiClient>

export interface PartyFinancials {
  sourceNote?: string
  scope: string
  transactions: Api['transactions']['list']
  ledger: Api['parties']['ledger']
  outstanding: Api['reports']['outstanding']
  ageing: Api['reports']['ageing']
  listParties: Api['parties']['list']
  salesInvoicePath: (id: string) => string
}

export function usePartyFinancialQuery<T>(scope: string, key: readonly unknown[], load: () => Promise<T>) {
  return useQuery({
    ...workspaceReadPolicy,
    queryKey: ['parties', scope, 'financials', ...key],
    queryFn: load,
  })
}
