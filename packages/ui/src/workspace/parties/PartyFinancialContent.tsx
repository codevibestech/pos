import type { ReactNode } from 'react'
import type { UseQueryResult } from '@tanstack/react-query'
import { AsyncError, ContentSkeleton, RefreshIndicator } from '../../components/AsyncState.tsx'
import { PagePagination } from '../../components/Pagination.tsx'

type FinancialPage = { page: number; perPage: number; totalCount: number }

export function PartyFinancialContent<T extends FinancialPage>({ result, label, onPageChange, children }: {
  result: UseQueryResult<T, unknown>
  label: string
  onPageChange: (page: number) => void
  children: (data: T) => ReactNode
}) {
  if (result.isError || result.isPaused) {
    return <AsyncError title={`Could not load ${label}.`} onRetry={() => { void result.refetch() }} />
  }
  if (!result.data) return <ContentSkeleton label={`Loading ${label}`} />
  const { page, perPage, totalCount } = result.data
  return <>
    {children(result.data)}
    <footer className="party-financial-pagination">
      {result.isFetching && <RefreshIndicator />}
      <PagePagination page={page} pageInfo={{ perPage, totalCount }} maxPage={10000}
        pending={result.isFetching} onPageChange={onPageChange} status={`Page ${page}`} />
    </footer>
  </>
}
