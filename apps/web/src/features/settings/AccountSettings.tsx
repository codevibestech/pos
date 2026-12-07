import { AccountSettingsView, AsyncError, ContentSkeleton } from '@pos/ui'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider.tsx'
import { sessionController } from '../auth/session.ts'

export default function AccountSettings() {
  const { context } = useAuth()
  const userId = context?.userId
  const cache = useQueryClient()
  const queryKey = ['account-profile', userId]
  const profile = useQuery({
    queryKey, enabled: Boolean(userId), retry: false, refetchOnWindowFocus: false,
    queryFn: () => sessionController.accountProfile(userId!),
  })
  if (!userId) return null
  if (!profile.data) return profile.isError || profile.isPaused
    ? <AsyncError title="Could not load your account profile." onRetry={() => { void profile.refetch() }} />
    : <ContentSkeleton label="Loading account profile" />
  return <AccountSettingsView key={userId} integration={{
    profile: profile.data,
    save: async input => {
      const saved = await sessionController.saveAccountProfile(userId, input)
      cache.setQueryData(queryKey, saved)
      return saved
    },
  }} />
}
