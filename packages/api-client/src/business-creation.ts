import { createApiClient, ApiError } from './index.ts';
import { businessCreationDraftSchema, businessCreationChanges, businessCreationCheckpointSchema, type BusinessCreationDraft, type BusinessCreationCheckpoint, type SessionResponse, type DeviceInput } from '@pos/contracts';
import { SessionStorageError, type SessionStore } from './session-persistence.ts';

export class BusinessCreationError extends Error {}

export interface BusinessCreationStore {
  read(): BusinessCreationCheckpoint | null;
  write(value: BusinessCreationCheckpoint | null): void;
}

export function createBusinessCreationPersistence(
  storage: () => SessionStore, key: string,
): BusinessCreationStore {
  return {
    read() {
      let raw: string | null;
      try { raw = storage().getItem(key); } catch { throw new SessionStorageError(); }
      if (raw === null) return null;
      try { return businessCreationCheckpointSchema.parse(JSON.parse(raw)); }
      catch {
        throw new BusinessCreationError('Saved business creation recovery data is invalid. Check the existing business before starting another creation.');
      }
    },
    write(value) {
      try {
        if (value === null) storage().removeItem(key);
        else storage().setItem(key, JSON.stringify(value));
      } catch { throw new SessionStorageError(); }
    },
  };
}

/** Runs inside the consumer's session lock. Temporary tenant tokens never enter the UI. */
export async function completeBusinessCreation(input: BusinessCreationDraft, options: {
  baseUrl: string;
  fetch?: typeof fetch;
  read: () => SessionResponse | null;
  write: (session: SessionResponse | null) => void;
  checkpoint: BusinessCreationStore;
  rotation?: {
    begin: (session: SessionResponse) => Promise<void>;
    complete: () => Promise<void>;
  };
  platform?: DeviceInput['platform'];
}) {
  const draft = businessCreationDraftSchema.parse(input);
  const initial = options.read();
  if (!initial)
    throw new ApiError(401, 'unauthorized', 'Sign in again.');
  let working: SessionResponse | null = initial;
  let ambiguous = false;
  let rotated = false;
  const begin = async () => { if (rotated)
    return; await options.rotation?.begin(initial); rotated = true; };
  const client = createApiClient({ baseUrl: options.baseUrl, ...(options.fetch ? { fetch: options.fetch } : {}), tokens: {
      getAccessToken: async () => working?.accessToken ?? null, getRefreshToken: async () => working?.refreshToken ?? null,
      saveTokens: async (accessToken, refreshToken) => { if (working)
        working = { ...working, accessToken, refreshToken }; },
      clearTokens: async () => { working = null; },
    }, beforeRefresh: async () => { await begin(); ambiguous = true; }, onSession: async (session) => { working = session; ambiguous = false; }, onRefreshRejected: async () => { ambiguous = false; } });
  const select = async (businessId: string) => {
    if (!working)
      throw new ApiError(401, 'unauthorized', 'Sign in again.');
    if (working.businessId === businessId)
      return;
    await begin();
    ambiguous = true;
    try {
      const deviceId = businessId === initial.businessId ? initial.deviceId : null;
      working = await client.auth.switchBusiness({ refreshToken: working.refreshToken, businessId, ...(deviceId ? { deviceId } : {}), ...(options.platform ? { platform: options.platform } : {}) });
      ambiguous = false;
    }
    catch (error) {
      if (error instanceof ApiError && error.status < 500)
        ambiguous = false;
      throw error;
    }
  };
  let checkpoint: BusinessCreationCheckpoint | undefined;
  try {
    const actor = await client.account.me();
    const stored = options.checkpoint.read();
    const previous = stored ? businessCreationCheckpointSchema.parse(stored) : null;
    if (previous && previous.userId !== actor.userId)
      throw new BusinessCreationError('A creation draft belongs to another account. Sign in with that account to recover it.');
    if (previous && JSON.stringify(previous.input) !== JSON.stringify(draft))
      throw new BusinessCreationError('Finish the pending business creation before starting or editing another draft.');
    if (previous?.originalBusinessId && previous.originalBusinessId !== initial.businessId)
      throw new BusinessCreationError('Select the original business before retrying this creation draft.');
    checkpoint = previous ?? { userId: actor.userId, originalBusinessId: initial.businessId, input: draft, created: false, complete: false };
    options.checkpoint.write(checkpoint);
    if (!checkpoint.created) {
      try {
        await client.account.createBusiness({ id: draft.id, name: draft.name });
      }
      catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409)
          throw error;
        // Recovery requires the exact checkpoint UUID, membership and stored profile.
        if (!working)
          throw error;
        await begin();
        ambiguous = true;
        try {
          working = await client.auth.refresh(working.refreshToken);
          ambiguous = false;
        }
        catch (failure) {
          if (failure instanceof ApiError && failure.status < 500)
            ambiguous = false;
          throw failure;
        }
        if (!working.businesses.some(row => row.id === draft.id))
          throw error;
        await select(draft.id);
        const { business } = await client.businesses.current();
        if (business.id !== draft.id || business.name !== draft.name || business.updatedByUserId !== actor.userId)
          throw error;
      }
      checkpoint = { ...checkpoint, created: true };
      options.checkpoint.write(checkpoint);
    }
    if (!checkpoint.complete) {
      await select(draft.id);
      const { business } = await client.businesses.current();
      if (business.id !== draft.id) throw new BusinessCreationError('Business context changed. No details were saved.');
      const patch = checkpoint.patch ?? { mutationId: draft.mutationId, baseVersion: business.version, changes: businessCreationChanges(draft) };
      checkpoint = { ...checkpoint, patch };
      options.checkpoint.write(checkpoint);
      try {
        await client.businesses.patch(patch);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error;
        const fresh = (await client.businesses.current()).business;
        const wanted = businessCreationChanges(draft);
        const matches = fresh.id === draft.id && JSON.stringify(fresh.businessTypes) === JSON.stringify(wanted.businessTypes) && fresh.industryType === wanted.industryType && fresh.registrationType === wanted.registrationType;
        if (!matches) throw new BusinessCreationError('Business was created, but its classification changed on the server. Review the created business profile before retrying this retained draft.');
        // A verified matching end state needs no overwrite or second create.
      }
      checkpoint = { ...checkpoint, complete: true };
      options.checkpoint.write(checkpoint);
    }
    if (checkpoint.originalBusinessId)
      await select(checkpoint.originalBusinessId);
    if (!working)
      throw new Error('Session unavailable. Sign in again.');
    options.write(working);
    await options.rotation?.complete();
    options.checkpoint.write(null);
    return { id: draft.id, name: draft.name };
  }
  catch (error) {
    // Restore the original tenant on an ordinary metadata failure; never reuse an ambiguous token.
    if (working && !ambiguous && checkpoint?.originalBusinessId) {
      try {
        await select(checkpoint.originalBusinessId);
      }
      catch {
        ambiguous = true;
      }
    }
    if (!working || ambiguous) {
      options.write(null);
      throw new ApiError(401, 'business_creation_interrupted', 'Business creation was interrupted. Sign in again and retry the retained draft.');
    }
    options.write(working);
    if (rotated)
      await options.rotation?.complete();
    throw error;
  }
}
