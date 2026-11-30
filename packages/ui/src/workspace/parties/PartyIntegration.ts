import type { PartiesQuery, ResolvedPartiesQuery, PartyPreviewDraft } from '@pos/contracts'
import type { PartyRow } from '../types.ts'

export interface PartyIntegration {
  scope: string
  canWrite: boolean
  loading: boolean
  refreshing?: boolean
  error: string
  retry: () => void
  loadDefinitions: () => void
  definitionsLoading: boolean
  definitionsError: string
  retryDefinitions: () => void
  summaryLoading?: boolean
  summaryRefreshing?: boolean
  summaryError?: string
  retrySummary?: () => void
  total: number
  query: ResolvedPartiesQuery
  setQuery: (changes: Partial<PartiesQuery>) => void
  filterCategory: (name: string) => void
  categoryName: string
  selected?: PartyRow | undefined
  selectedLoading: boolean
  selectedRefreshing?: boolean
  selectedNotFound?: boolean
  retrySelected?: () => void
  selectedError: string
  loadEditor: (id: string) => Promise<PartyRow>
  createSalesInvoice?: (partyId: string) => void
  save: (draft: PartyPreviewDraft, initial: PartyRow | undefined, operationId: string) => Promise<void>
  restore: (id: string) => Promise<void>
}
