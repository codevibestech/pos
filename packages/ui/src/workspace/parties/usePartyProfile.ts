import { useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { uuidv7 } from "uuidv7";
import { createPartySave } from "@pos/api-client";
import type { PartyBankDetails, PartyDefinition, PartyPreviewDraft, PartyProfile } from "@pos/contracts";
import { toast } from "../../store/toastStore.ts";
import { workspaceReadPolicy } from "../readPolicy.ts";
import type { PartyRow } from "../types.ts";
import type { PartyIntegration } from "./PartyIntegration.ts";
import type { PartyRowSource } from "./usePartyListing.ts";
import { partyForm, partyFormBank, partyFormInput } from "./partyForm.ts";
import { partyCategoryName, partyWorkspaceKey, refreshPartyWorkspace, requirePartyOwner, type PartyWorkspaceAccess } from "./partyWorkspace.ts";

type EditorSnapshot = { profile: PartyProfile; draft: PartyPreviewDraft };
type SaveCommand = { draftJson: string; save: ReturnType<typeof createPartySave> };

function snapshotKey(id: string, version: number | undefined) {
  return `${id}:${version}`;
}

export function usePartyProfile({
  access, categories, detailId, toRow, loadDefinitions, definitionsReady, hasFields, fieldsFetching, fieldsError, retryDefinitions,
}: {
  access: PartyWorkspaceAccess;
  categories: readonly PartyDefinition[];
  detailId: string;
  toRow: (profile: PartyRowSource) => PartyRow;
  loadDefinitions: () => void;
  definitionsReady: boolean;
  hasFields: boolean;
  fieldsFetching: boolean;
  fieldsError: unknown;
  retryDefinitions: () => void;
}): Pick<PartyIntegration, "selected" | "selectedLoading" | "selectedRefreshing" | "selectedNotFound" |
  "selectedError" | "retrySelected" | "loadEditor" | "save"> {
  const cache = useQueryClient();
  const { scope, canWrite } = access;
  const prefix = partyWorkspaceKey(scope);
  const store = useRef({ scope, snapshots: new Map<string, EditorSnapshot>(), commands: new Map<string, SaveCommand>() });
  // Keep private bank data and retry commands in the scope that loaded them.
  if (store.current.scope !== scope) store.current = { scope, snapshots: new Map(), commands: new Map() };
  const { snapshots, commands } = store.current;

  function rememberProfile(profile: PartyProfile, bank: PartyBankDetails | null): PartyRow {
    const draft = partyForm(profile, partyCategoryName(categories, profile.categoryId) ?? "", bank);
    snapshots.set(snapshotKey(profile.id, profile.version), { profile, draft });
    return { ...toRow(profile), version: profile.version, details: draft };
  }

  function loadEditor(id: string): Promise<PartyRow> {
    return access.read(async (api) => {
      loadDefinitions();
      // Both reads must settle before the verified business session is released.
      const [profileResult, bankResult] = await Promise.allSettled([
        api.get(id),
        canWrite ? api.bankDetails(id) : Promise.resolve(null),
      ]);
      if (profileResult.status === "rejected") throw profileResult.reason;
      if (bankResult.status === "rejected") throw bankResult.reason;
      let profile = profileResult.value.party;
      const bank = bankResult.value;
      if (bank && bank.version !== profile.version) {
        profile = (await api.get(id)).party;
        if (bank.version !== profile.version) throw new Error("Party changed while loading. Try again.");
      }
      return rememberProfile(profile, bank?.details ?? null);
    });
  }

  const selected = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "detail", detailId],
    enabled: definitionsReady && !!detailId && detailId !== "new",
    retry: false,
    placeholderData: (party, previous) =>
      previous?.queryKey[1] === scope && party?.id === detailId ? party : undefined,
    queryFn: () => loadEditor(detailId),
  });

  function selectedParty() {
    if (!selected.data) return undefined;
    const row = selected.data;
    const snapshot = snapshots.get(snapshotKey(row.id, row.version));
    // Definition names can change independently of the profile version.
    const category = snapshot ? partyCategoryName(categories, snapshot.profile.categoryId) ?? "" : row.category;
    return {
      ...row,
      category,
      ...(row.details ? { details: { ...row.details, category } } : {}),
    };
  }

  function prepareSave(draft: PartyPreviewDraft, initial: PartyRow | undefined) {
    const existing = initial ? snapshots.get(snapshotKey(initial.id, initial.version)) : undefined;
    if (initial && !existing) throw new Error("Load this party again before editing.");
    const category = draft.category ? categories.find((item) => item.name === draft.category) : null;
    if (draft.category && !category) throw new Error("Choose an existing category.");
    const canAddOpening = !existing || (!existing.profile.openingEntry && !existing.profile.archivedAt);
    const profile = partyFormInput(draft, category?.id ?? null, initial?.id ?? uuidv7(), uuidv7(), canAddOpening ? uuidv7() : undefined);
    const bank = partyFormBank(draft);
    return createPartySave({
      profile,
      ...(existing ? { existing: existing.profile } : {}),
      bank,
      bankChanged: JSON.stringify(bank) !== JSON.stringify(existing ? partyFormBank(existing.draft) : null),
      bankMutationId: uuidv7(),
      openingMutationId: uuidv7(),
    });
  }

  async function save(draft: PartyPreviewDraft, initial: PartyRow | undefined, operationId: string) {
    requirePartyOwner(canWrite);
    const draftJson = JSON.stringify(draft);
    let command = commands.get(operationId);
    if (command && command.draftJson !== draftJson) {
      throw new Error("A previous save is unresolved. Retry the unchanged form before making further changes.");
    }
    if (!command) {
      command = { draftJson, save: prepareSave(draft, initial) };
      commands.set(operationId, command);
    }
    const { save } = command;
    const result = await access.write((api) => save.save({ parties: api }));
    if (!result.bankChanged) {
      const bank = partyFormBank(draft);
      let details: PartyBankDetails | null = null;
      if (bank) {
        const { confirmAccountNumber: _confirmation, ...bankDetails } = bank;
        details = bankDetails;
      }
      const row = rememberProfile(result.party, details);
      cache.setQueryData([...prefix, "detail", result.party.id], row);
    }
    commands.delete(operationId);
    toast.success("Party saved.");
    // Re-read detail only when bank changes affect the saved version.
    await refreshPartyWorkspace(cache, scope, result.bankChanged);
  }

  const selectedError = selected.error ?? fieldsError;
  return {
    selected: selectedParty(),
    selectedLoading: !selected.data && (selected.isFetching || (!hasFields && fieldsFetching)),
    selectedRefreshing: Boolean(selected.data && (selected.isFetching || fieldsFetching)),
    selectedNotFound: selected.error instanceof Error && "status" in selected.error && selected.error.status === 404,
    selectedError: selectedError instanceof Error ? selectedError.message : "",
    retrySelected: () => {
      if (hasFields) void selected.refetch();
      else retryDefinitions();
    },
    loadEditor,
    save,
  };
}
