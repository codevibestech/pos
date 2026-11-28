import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { BusinessCatalogs, BusinessProfileResponse, PatchBusinessInput } from '@pos/contracts'
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx'
import { useAuth } from '../../components/auth/AuthProvider.tsx'
import CompanySettingsView from './CompanySettings.tsx'
import { workspaceReadPolicy } from '../readPolicy.ts'

export interface BusinessSettingsSource {
  businessCatalogs(): Promise<BusinessCatalogs>
  businessProfile(businessId: string): Promise<BusinessProfileResponse>
  saveBusinessProfile(businessId: string, input: PatchBusinessInput): Promise<BusinessProfileResponse>
}

export function ConnectedCompanySettings({ source, saveInFooter }: { source: BusinessSettingsSource; saveInFooter?: boolean }) {
  const { context } = useAuth()
  const queries = useQueryClient()
  const businessId = context?.businessId ?? null
  const profileKey = ['business-profile', context?.userId, businessId]
  const queryOptions = { ...workspaceReadPolicy, retry: false } as const
  const catalogs = useQuery({
    ...queryOptions,
    queryKey: ['business-catalogs', context?.userId],
    queryFn: source.businessCatalogs,
    staleTime: 300_000,
  })
  const profile = useQuery({
    ...queryOptions,
    queryKey: profileKey,
    queryFn: () => source.businessProfile(businessId!),
    enabled: businessId !== null,
  })

  if ((!catalogs.data && catalogs.error) || (!profile.data && profile.error)) {
    return <AsyncError title="Could not load business settings." onRetry={() => {
      void catalogs.refetch()
      if (businessId) void profile.refetch()
    }} />
  }
  if (!catalogs.data || (businessId && !profile.data)) {
    return <ContentSkeleton label="Loading business settings" />
  }
  return <CompanySettingsView key={businessId ?? 'account'} saveInFooter={saveInFooter ?? false} integration={{
    profile: profile.data?.business ?? null,
    catalogs: catalogs.data,
    canEdit: context?.role === 'owner',
    save: async input => {
      const result = await source.saveBusinessProfile(businessId!, input)
      queries.setQueryData(profileKey, result)
      return result.business
    },
    reload: async () => {
      const result = await profile.refetch()
      if (result.error) throw result.error
      return result.data!.business
    },
  }} />
}
