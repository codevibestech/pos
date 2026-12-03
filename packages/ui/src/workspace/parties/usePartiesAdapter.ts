import { useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { uuidv7 } from "uuidv7";
import type { PartyWorkspaceRunner } from "@pos/api-client";
import { useAuth } from "../../components/auth/AuthProvider.tsx";
import type { PartyIntegration } from "./PartyIntegration.ts";
import { partyWorkspaceKey, refreshPartyWorkspace, usePartyMutationCommands, type PartyWorkspaceAccess } from "./partyWorkspace.ts";
import { usePartyDefinitions } from "./usePartyDefinitions.ts";
import { usePartyListing } from "./usePartyListing.ts";
import { usePartyProfile } from "./usePartyProfile.ts";

export function usePartiesAdapter(
  basePath: string,
  run: PartyWorkspaceRunner,
  createPartyHostPath?: string,
  readRun = run,
  loadReportCategories = false,
) {
  const { context } = useAuth();
  const { key: routeKey, pathname } = useLocation();
  const cache = useQueryClient();
  const userId = context?.userId ?? "";
  const businessId = context?.businessId ?? "";
  const scope = `${userId}:${businessId}`;
  const canWrite = context?.role === "owner";
  const access: PartyWorkspaceAccess = {
    scope,
    canWrite,
    read: (work) => readRun({ userId, businessId }, work),
    write: (work) => run({ userId, businessId }, work),
  };
  const onPartyRoute = !!businessId && (pathname === basePath || pathname.startsWith(`${basePath}/`));
  const onEmbeddedCreate = !!businessId && canWrite && pathname.replace(/\/$/, "") === createPartyHostPath;
  const onReportRoute = !!businessId && loadReportCategories;
  const detailId = onPartyRoute ? pathname.slice(basePath.length + 1) : "";

  const runCommand = usePartyMutationCommands(access);
  const definitions = usePartyDefinitions(access, { routeKey, onPartyRoute, onEmbeddedCreate, onReportRoute, detailId }, runCommand);
  const { categories, categoriesQuery, fieldsQuery } = definitions;
  const { listing, toRow, state: listingState, totals } = usePartyListing(access, onPartyRoute, categories);
  const profile = usePartyProfile({
    access,
    categories,
    detailId,
    toRow,
    loadDefinitions: definitions.state.loadDefinitions,
    definitionsReady: !!categoriesQuery.data && !!fieldsQuery.data,
    hasFields: !!fieldsQuery.data,
    fieldsFetching: fieldsQuery.isFetching,
    fieldsError: fieldsQuery.error,
    retryDefinitions: definitions.state.retryDefinitions,
  });

  function changeArchiveStatus(id: string, restore: boolean) {
    return runCommand(`party:${id}:${restore}`, () => {
      let command: { mutationId: string; baseVersion: number } | undefined;
      return () => access.write(async (api) => {
        command ??= { mutationId: uuidv7(), baseVersion: (await api.get(id)).party.version };
        return restore ? api.restore(id, command) : api.archive(id, command);
      });
    }, async () => {
      await cache.invalidateQueries({ queryKey: [...partyWorkspaceKey(scope), "detail"], refetchType: "none" });
      await refreshPartyWorkspace(cache, scope, false);
    });
  }

  const integration: PartyIntegration = {
    scope,
    canWrite,
    ...listingState,
    ...definitions.state,
    ...profile,
    retry: () => { void Promise.all([listing.refetch(), categoriesQuery.refetch()]); },
    restore: (id) => changeArchiveStatus(id, true),
  };

  return {
    ...(onPartyRoute || onEmbeddedCreate ? {
      partyIntegration: integration,
      parties: listing.data?.parties.map(toRow) ?? [],
      partyCategories: categories.filter((item) => !item.archivedAt).map((item) => item.name),
      partySettings: definitions.settings,
      partySummary: totals,
      savePartyCategory: definitions.savePartyCategory,
      deletePartyCategory: definitions.deletePartyCategory,
      savePartySettings: definitions.savePartySettings,
      deleteParty: (id: string) => changeArchiveStatus(id, false),
    } : {}),
    ...(onReportRoute ? {
      partyReportCategories: {
        options: categories,
        pending: categoriesQuery.isPending && !categoriesQuery.isPaused,
        error: categoriesQuery.isError || categoriesQuery.isPaused,
        retry: () => { void categoriesQuery.refetch(); },
      },
    } : {}),
  };
}
