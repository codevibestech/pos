import { createPartyOpeningEntrySchema, createPartySchema, patchPartySchema, setPartyBankDetailsSchema, type CreatePartyInput, type SetPartyBankDetailsInput, type PartyProfile } from '@pos/contracts';
import type { createApiClient } from './index.ts';

type PartySaveClient = { parties: Pick<ReturnType<typeof createApiClient>['parties'], 'create' | 'patch' | 'createOpeningEntry' | 'setBankDetails'> };

/** In-memory editor command. Never persist private bank data in browser storage.
 * A retry replays identical commands, including after a lost response. */
export function createPartySave(input: {
  profile: CreatePartyInput; existing?: PartyProfile; bank: SetPartyBankDetailsInput['details'];
  bankChanged: boolean; bankMutationId: string;
  openingMutationId?: string;
}) {
  const profile = createPartySchema.parse(input.profile);
  if (input.existing?.id && input.existing.id !== profile.id) throw new Error('Party save target changed.');
  const { id, mutationId, openingEntry, ...changes } = profile;
  const patch = input.existing ? patchPartySchema.parse({ mutationId, baseVersion: input.existing.version, changes }) : null;
  const opening = input.existing && openingEntry ? createPartyOpeningEntrySchema.parse({
    mutationId: input.openingMutationId, baseVersion: input.existing.version, openingEntry,
  }) : null;
  let opened: PartyProfile | null = null;
  let saved: PartyProfile | null = null;
  let bankCommand: SetPartyBankDetailsInput | null = null;
  let complete = false;
  const result = () => {
    if (!saved) throw new Error('Party profile has not been confirmed.');
    // A bank write advances the resource version without returning the full
    // profile; consumers must re-read that case rather than cache an old version.
    return { party: saved, bankChanged: input.bankChanged, openingChanged: !!openingEntry };
  };
  let running: Promise<ReturnType<typeof result>> | null = null;
  const run = async (api: PartySaveClient) => {
    if (complete) return result();
    if (opening) opened ??= (await api.parties.createOpeningEntry(id, opening)).party;
    try {
      saved ??= (patch ? await api.parties.patch(id, { ...patch, baseVersion: opened?.version ?? patch.baseVersion }) : await api.parties.create(profile)).party;
    } catch (error) {
      if (!opened) throw error;
      throw new Error(`Opening balance saved. Profile changes are not confirmed. Retry the unchanged form. ${error instanceof Error ? error.message : ''}`, { cause: error });
    }
    if (input.bankChanged) {
      bankCommand ??= setPartyBankDetailsSchema.parse({ mutationId: input.bankMutationId, baseVersion: saved.version, details: input.bank });
      try { await api.parties.setBankDetails(id, bankCommand); }
      catch (error) { throw new Error(`Party profile saved. Bank details are not confirmed. Retry the unchanged form to finish. ${error instanceof Error ? error.message : ''}`, { cause: error }); }
    }
    complete = true;
    return result();
  };
  return { save: (api: PartySaveClient) => running ??= run(api).finally(() => { running = null; }) };
}
