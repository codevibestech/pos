import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AccountProfile, PatchAccountProfileInput } from '@pos/contracts';
import AccountSettingsView from './AccountSettings.tsx';
import { AsyncError, ContentSkeleton } from '../../components/AsyncState.tsx';

export function ConnectedAccountSettings({ userId, load, save }: {
  userId: string;
  load(): Promise<AccountProfile>;
  save(input: PatchAccountProfileInput): Promise<AccountProfile>;
}) {
  const cache = useQueryClient(), queryKey = ['account-profile', userId];
  const profile = useQuery({ queryKey, queryFn: load, retry: false, refetchOnWindowFocus: false });
  if (!profile.data) return profile.isError || profile.isPaused
    ? <AsyncError title="Could not load your account profile." onRetry={() => { void profile.refetch(); }} />
    : <ContentSkeleton label="Loading account profile" />;
  return <AccountSettingsView key={userId} integration={{ profile: profile.data, save: async input => {
    const saved = await save(input); cache.setQueryData(queryKey, saved); return saved;
  } }} />;
}
