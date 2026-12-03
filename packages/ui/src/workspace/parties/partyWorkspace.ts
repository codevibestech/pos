import { useRef } from "react";
import type { PartyWorkspaceApi } from "@pos/api-client";
import type { PartyDefinition } from "@pos/contracts";
import type { QueryClient } from "@tanstack/react-query";

type RunPartyRequest = <T>(work: (api: PartyWorkspaceApi) => Promise<T>) => Promise<T>;

export interface PartyWorkspaceAccess {
  scope: string;
  canWrite: boolean;
  read: RunPartyRequest;
  write: RunPartyRequest;
}

export function partyWorkspaceKey(scope: string) {
  return ["parties", scope] as const;
}

export function partyCategoryName(categories: readonly PartyDefinition[], id: string | null | undefined) {
  return categories.find((category) => category.id === id)?.name;
}

export function requirePartyOwner(canWrite: boolean) {
  if (!canWrite) throw new Error("Only the current business owner can make this change.");
}

export async function refreshPartyWorkspace(cache: QueryClient, scope: string, refreshDetail: boolean) {
  const prefix = partyWorkspaceKey(scope);
  await Promise.all([
    cache.invalidateQueries({ queryKey: [...prefix, "list"] }),
    cache.invalidateQueries({ queryKey: [...prefix, "summary"] }),
    cache.invalidateQueries({ queryKey: [...prefix, "financials"] }),
    cache.invalidateQueries({ queryKey: [...prefix, "selector"] }),
    ...(refreshDetail ? [cache.invalidateQueries({ queryKey: [...prefix, "detail"] })] : []),
    cache.invalidateQueries({ queryKey: ["invoice-party-picker", scope] }),
    cache.invalidateQueries({ queryKey: ["invoice-party-profile", scope] }),
  ]);
}

/** Keep failed commands available for retry within their original workspace. */
export function usePartyMutationCommands({ scope, canWrite }: PartyWorkspaceAccess) {
  type Command = () => Promise<unknown>;
  const store = useRef({ scope, commands: new Map<string, Command>() });
  if (store.current.scope !== scope) store.current = { scope, commands: new Map() };
  const { commands } = store.current;

  return async (key: string, build: () => Command, refresh: (result: unknown) => Promise<void>) => {
    requirePartyOwner(canWrite);
    let command = commands.get(key);
    if (!command) {
      command = build();
      commands.set(key, command);
    }
    const result = await command();
    commands.delete(key);
    await refresh(result);
  };
}
