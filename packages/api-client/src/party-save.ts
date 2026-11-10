import { createPartySchema, patchPartySchema, setPartyBankDetailsSchema, type CreatePartyInput, type SetPartyBankDetailsInput, type PartyProfile } from '@pos/contracts';
import type { createApiClient } from './index.ts';

type PartySaveClient = { parties: Pick<ReturnType<typeof createApiClient>['parties'], 'create' | 'patch' | 'setBankDetails'> };

/** In-memory editor command. Never persist private bank data in browser storage.
 * A retry replays identical commands, including after a lost response. */
export function createPartySave(input: {
  profile: CreatePartyInput; existing?: PartyProfile; bank: SetPartyBankDetailsInput['details'];
  bankChanged: boolean; bankMutationId: string;
}) {
  const profile = createPartySchema.parse(input.profile);
  if (input.existing?.id && input.existing.id !== profile.id) throw new Error('Party save target changed.');
  const { id, mutationId, openingEntry: _opening, ...changes } = profile;
  const patch = input.existing ? patchPartySchema.parse({ mutationId, baseVersion: input.existing.version, changes }) : null;
  let saved: PartyProfile | null = null;
  let bankCommand: SetPartyBankDetailsInput | null = null;
  let complete = false;
  let running: Promise<void> | null = null;
  const run = async (api: PartySaveClient) => {
    if (complete) return;
    saved ??= (patch ? await api.parties.patch(id, patch) : await api.parties.create(profile)).party;
    if (input.bankChanged) {
      bankCommand ??= setPartyBankDetailsSchema.parse({ mutationId: input.bankMutationId, baseVersion: saved.version, details: input.bank });
      try { await api.parties.setBankDetails(id, bankCommand); }
      catch (error) { throw new Error(`Party profile saved. Bank details are not confirmed. Retry the unchanged form to finish. ${error instanceof Error ? error.message : ''}`, { cause: error }); }
    }
    complete = true;
  };
  return { save: (api: PartySaveClient) => running ??= run(api).finally(() => { running = null; }) };
}
