import type { createApiClient } from './index.ts'
import type { TransactionsQuery, TransactionsResponse } from '@pos/contracts'
import { sumPaise } from '@pos/domain'

type Client = ReturnType<typeof createApiClient>

async function findPartyIds(api: Client, phone: string) {
  const digits = phone.replace(/[\s()+-]/g, '')
  if (!/^\d+$/.test(digits)) return []
  const ids = new Set<string>()
  for (let page = 1; ; page++) {
    const result = await api.parties.list({ search: digits, page, perPage: 100, includeArchived: 'true' })
    for (const party of result.parties) {
      if (party.phone?.includes(digits)) ids.add(party.id)
    }
    if (page * 100 >= result.totalCount) return [...ids]
  }
}

export async function loadPurchaseInvoices(
  api: Client,
  { mobile, page = 1, perPage = 25, ...query }: Omit<TransactionsQuery, 'kind' | 'sortBy'> & { mobile?: string },
): Promise<TransactionsResponse> {
  const parties = mobile ? await findPartyIds(api, mobile) : [query.partyId]
  const statuses = query.status === 'unpaid' ? (['unpaid', 'partial'] as const) : [query.status]
  const filters = parties.flatMap((partyId) => statuses.map((status) => ({ ...query, kind: 'purchase' as const, sortBy: 'date' as const, partyId, status })))
  if (filters.length === 1) return api.transactions.list({ ...filters[0], page, perPage })

  const end = page * perPage
  // The API accepts one party and one settlement status per query.
  // Fetch each sorted prefix, then page the combined results in the same order.
  const groups: TransactionsResponse[] = []
  for (const filter of filters) {
    const chunkSize = Math.min(100, end)
    const first = await api.transactions.list({ ...filter, page: 1, perPage: chunkSize })
    for (let next = 2; (next - 1) * chunkSize < Math.min(first.totalCount, end); next++) {
      const batch = await api.transactions.list({ ...filter, page: next, perPage: chunkSize })
      first.transactions.push(...batch.transactions)
    }
    groups.push(first)
  }
  const direction = query.sortDirection === 'asc' ? 1 : -1
  const rows = groups
    .flatMap((group) => group.transactions)
    .sort(
      (left, right) =>
        direction * left.transaction.date.localeCompare(right.transaction.date) ||
        left.transaction.id.localeCompare(right.transaction.id),
    )
  const sum = (key: keyof TransactionsResponse['summary']) => sumPaise(groups.map((group) => group.summary[key]))
  return {
    page,
    perPage,
    transactions: rows.slice(end - perPage, end),
    totalCount: groups.reduce((count, group) => count + group.totalCount, 0),
    summary: {
      activeCount: sum('activeCount'),
      cancelledCount: sum('cancelledCount'),
      totalPaise: sum('totalPaise'),
      settledPaise: sum('settledPaise'),
      remainingPaise: sum('remainingPaise'),
      overduePaise: sum('overduePaise'),
      cancelledTotalPaise: sum('cancelledTotalPaise'),
    },
  }
}
