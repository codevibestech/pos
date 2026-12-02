import { useEffect, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { uuidv7 } from "uuidv7";
import { formatINR } from "@pos/domain";
import {
  createPartySave,
  type PartyWorkspaceApi,
  type PartyWorkspaceRunner,
} from "@pos/api-client";
import {
  partiesQuerySchema,
  partyDefinitionSchema,
  partyDefinitionResponseSchema,
  type PartyProfile,
  type PartyDefinition,
  type PartyPreviewDraft,
  type PartySettingsPreview,
} from "@pos/contracts";
import { useAuth } from "../../components/auth/AuthProvider.tsx";
import { toast } from "../../store/toastStore.ts";
import type { PartyRow } from "../types.ts";
import type { PartyIntegration } from "./PartyIntegration.ts";
import { partyForm, partyFormInput, partyFormBank } from "./partyForm.ts";
import { workspaceReadPolicy as partyReadPolicy } from "../readPolicy.ts";

export function usePartiesAdapter(
  basePath: string,
  run: PartyWorkspaceRunner,
  createPartyHostPath?: string,
  readRun = run,
) {
  const { context } = useAuth();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const cache = useQueryClient();
  const userId = context?.userId ?? "",
    businessId = context?.businessId ?? "";
  const scope = `${userId}:${businessId}`;
  const enabled =
    !!businessId &&
    (location.pathname === basePath || location.pathname.startsWith(`${basePath}/`));
  const canWrite = context?.role === "owner";
  const createEnabled =
    !!businessId && canWrite && location.pathname.replace(/\/$/, "") === createPartyHostPath;
  const parsed = partiesQuerySchema.safeParse(
    Object.fromEntries(
      ["page", "search", "categoryId", "type", "sortBy", "sortOrder", "includeArchived", "balanceDirection", "asOfDate"].flatMap((key) =>
        params.has(key) ? [[key, params.get(key)!]] : [],
      ),
    ),
  );
  const query = parsed.success ? parsed.data : partiesQuerySchema.parse({});
  const [search, setSearch] = useState(query.search);
  const [definitionsRequest, setDefinitionsRequest] = useState<string | null>(null);
  const definitionScope = scope + ":" + location.key;
  const definitionsRequested = definitionsRequest === definitionScope;
  const requestDefinitions = () => setDefinitionsRequest(definitionScope);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.search), 250);
    return () => clearTimeout(timer);
  }, [query.search]);
  const listQuery = { ...query, search, includeBalance: "true" } as const;
  const prefix = ["parties", scope] as const;
  const call = <T>(work: (api: PartyWorkspaceApi) => Promise<T>) =>
    run({ userId, businessId }, work);
  const callRead = <T>(work: (api: PartyWorkspaceApi) => Promise<T>) =>
    readRun({ userId, businessId }, work);
  const read = async (
    list: PartyWorkspaceApi["listCategories"] | PartyWorkspaceApi["listFields"],
  ) => {
    const result: PartyDefinition[] = [];
    for (let page = 1; ; page++) {
      const response = await list({ page, perPage: 100, includeArchived: "true" });
      result.push(...response.definitions);
      if (result.length >= response.totalCount || !response.definitions.length) return result;
    }
  };
  const createDefinitionsRequested = createEnabled && definitionsRequested;
  const categoriesQuery = useQuery({
    ...partyReadPolicy,
    queryKey: [...prefix, "categories"],
    enabled: enabled || createDefinitionsRequested,
    retry: false,
    queryFn: () => callRead((api) => read(api.listCategories)),
  });
  const detailId = enabled ? location.pathname.slice(basePath.length + 1) : "";
  const shouldLoadFields =
    createDefinitionsRequested || (enabled && (!!detailId || definitionsRequested));
  const fieldsQuery = useQuery({
    ...partyReadPolicy,
    queryKey: [...prefix, "fields"],
    enabled: shouldLoadFields,
    retry: false,
    queryFn: () => callRead((api) => read(api.listFields)),
  });
  const listing = useQuery({
    ...partyReadPolicy,
    queryKey: [...prefix, "list", listQuery],
    enabled,
    retry: false,
    queryFn: () => callRead((api) => api.list(listQuery)),
  });
  const summary = useQuery({
    ...partyReadPolicy,
    queryKey: [...prefix, "summary", query.asOfDate ?? "today"],
    enabled,
    queryFn: () => callRead((api) => api.summary(query.asOfDate ? { asOfDate: query.asOfDate } : {})),
  });
  const categories = categoriesQuery.data ?? [];
  const fields = fieldsQuery.data ?? [];
  const row = (
    profile: Pick<PartyProfile, "id" | "name" | "phone" | "type" | "categoryId" | "archivedAt"> & {
      balancePaise?: number | undefined;
    },
  ): PartyRow => {
    const balance =
      profile.balancePaise ??
      listing.data?.parties.find((party) => party.id === profile.id)?.balancePaise;
    return {
      id: profile.id,
      name: profile.name,
      phone: profile.phone ?? "",
      type: profile.type === "customer" ? "Customer" : "Supplier",
      category: categories.find((item) => item.id === profile.categoryId)?.name ?? "",
      direction:
        balance === undefined || balance === 0 ? "settled" : balance > 0 ? "collect" : "pay",
      displayBalance: balance === undefined ? "—" : formatINR(Math.abs(balance)).slice(1),
      ...(balance === undefined ? {} : { balancePaise: balance }),
      archived: !!profile.archivedAt,
    };
  };
  const editors = useRef(
    new Map<string, { profile: PartyProfile; draft: PartyPreviewDraft; scope: string }>(),
  );
  const commands = useRef(
    new Map<string, { json: string; save: ReturnType<typeof createPartySave>; scope: string }>(),
  );
  // Commands and bank data never survive account/business changes.
  const previous = useRef(scope);
  if (previous.current !== scope) {
    editors.current.clear();
    commands.current.clear();
    previous.current = scope;
  }
  const loadEditor = async (id: string): Promise<PartyRow> =>
    callRead(async (api) => {
      requestDefinitions();
      // Independent reads share the verified scope. Wait for both on failure too,
      // so no request can outlive the business lock.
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
        if (bank.version !== profile.version)
          throw new Error("Party changed while loading. Try again.");
      }
      const draft = partyForm(
        profile,
        categories.find((item) => item.id === profile.categoryId)?.name ?? "",
        bank?.details ?? null,
      );
      editors.current.set(`${id}:${profile.version}`, { profile, draft, scope });
      return { ...row(profile), version: profile.version, details: draft };
    });
  const selected = useQuery({
    ...partyReadPolicy,
    queryKey: [...prefix, "detail", detailId],
    enabled:
      enabled && !!categoriesQuery.data && !!fieldsQuery.data && !!detailId && detailId !== "new",
    retry: false,
    placeholderData: (party, previous) =>
      previous?.queryKey[1] === scope && party?.id === detailId ? party : undefined,
    queryFn: () => loadEditor(detailId),
  });
  // Definition timestamps are not party versions. Resolve labels from current
  // definitions without re-reading the profile and private bank metadata.
  const selectedProfile =
    selected.data && editors.current.get(`${selected.data.id}:${selected.data.version}`)?.profile;
  const selectedCategory = selectedProfile
    ? (categories.find((item) => item.id === selectedProfile.categoryId)?.name ?? "")
    : (selected.data?.category ?? "");
  const selectedParty = selected.data
    ? {
        ...selected.data,
        category: selectedCategory,
        ...(selected.data.details
          ? { details: { ...selected.data.details, category: selectedCategory } }
          : {}),
      }
    : undefined;
  const refreshList = async ({ detail = true } = {}) => {
    await Promise.all([
      cache.invalidateQueries({ queryKey: [...prefix, "list"] }),
      cache.invalidateQueries({ queryKey: [...prefix, "summary"] }),
      ...(detail ? [cache.invalidateQueries({ queryKey: [...prefix, "detail"] })] : []),
      cache.invalidateQueries({ queryKey: ["invoice-party-picker", scope] }),
      cache.invalidateQueries({ queryKey: ["invoice-party-profile", scope] }),
    ]);
  };
  const refreshDefinitions = async (kind: "categories" | "fields", result: unknown) => {
    const definitions = Array.isArray(result)
      ? partyDefinitionSchema.array().safeParse(result)
      : partyDefinitionResponseSchema.transform((value) => [value.definition]).safeParse(result);
    const queryKey = [...prefix, kind];
    if (definitions.success && cache.getQueryData(queryKey)) {
      cache.setQueryData<PartyDefinition[]>(
        queryKey,
        (rows) =>
          rows &&
          definitions.data.reduce((updated, definition) => {
            const found = updated.some((row) => row.id === definition.id);
            return found
              ? updated.map((row) => (row.id === definition.id ? { ...row, ...definition } : row))
              : [...updated, definition];
          }, rows),
      );
    } else await cache.invalidateQueries({ queryKey });
  };
  const requireOwner = () => {
    if (!canWrite) throw new Error("Only the current business owner can make this change.");
  };
  const operations = useRef(new Map<string, { scope: string; run: () => Promise<unknown> }>());
  if ([...operations.current.values()].some((value) => value.scope !== scope))
    operations.current.clear();
  const stable = async (
    key: string,
    build: () => () => Promise<unknown>,
    refreshKind: "parties" | "categories" | "fields" = "parties",
  ) => {
    requireOwner();
    let operation = operations.current.get(key);
    if (!operation) {
      operation = { scope, run: build() };
      operations.current.set(key, operation);
    }
    const result = await operation.run();
    operations.current.delete(key);
    if (refreshKind === "parties") {
      // Lifecycle writes change list membership, not other parties' ledger facts.
      await cache.invalidateQueries({ queryKey: [...prefix, "detail"], refetchType: "none" });
      await refreshList({ detail: false });
    } else await refreshDefinitions(refreshKind, result);
  };
  const saveCategory = (previous: string | null, name: string) =>
    stable(
      `categories:${previous}:${name}`,
      () => {
        const found =
          previous === null
            ? null
            : categories.find((item) => item.name === previous && !item.archivedAt);
        if (previous !== null && !found)
          throw new Error("Definition changed. Reload before saving.");
        const mutationId = uuidv7(),
          id = found?.id ?? uuidv7();
        return () =>
          call((api) =>
            found
              ? api.renameCategory(id, { mutationId, baseVersion: found.version, name })
              : api.createCategory({ id, mutationId, name }),
          );
      },
      "categories",
    );
  const lifecycle = (id: string, restore: boolean) =>
    stable(`party:${id}:${restore}`, () => {
      let command: { mutationId: string; baseVersion: number } | undefined;
      return () =>
        call(async (api) => {
          command ??= { mutationId: uuidv7(), baseVersion: (await api.get(id)).party.version };
          return restore ? api.restore(id, command) : api.archive(id, command);
        });
    });
  const integration: PartyIntegration = {
    scope,
    canWrite,
    loading: parsed.success && listing.isFetching && !listing.data,
    refreshing: Boolean(listing.data && listing.isFetching),
    error: !parsed.success
      ? "Invalid party filters. Clear the URL filters and retry."
      : listing.error || listing.isPaused
        ? "Could not load parties."
        : "",
    retry: () => {
      void Promise.all([listing.refetch(), categoriesQuery.refetch()]);
    },
    summaryLoading: summary.isFetching && !summary.data,
    summaryRefreshing: Boolean(summary.data && summary.isFetching),
    summaryError: summary.isError || summary.isPaused ? "Could not load business-wide party totals." : "",
    retrySummary: () => { void summary.refetch(); },
    total: listing.data?.totalCount ?? 0,
    query,
    loadDefinitions: requestDefinitions,
    definitionsLoading: shouldLoadFields && !fieldsQuery.data && !fieldsQuery.error,
    definitionsError: fieldsQuery.error instanceof Error ? fieldsQuery.error.message : "",
    retryDefinitions: () => {
      void fieldsQuery.refetch();
    },
    setQuery: (changes) => {
      const next = new URLSearchParams(params);
      next.set("page", "1");
      for (const [key, value] of Object.entries(changes)) {
        if (value === undefined || value === "") next.delete(key);
        else next.set(key, String(value));
      }
      setParams(next, { replace: true });
    },
    selected: selectedParty,
    selectedLoading:
      !selected.data && (selected.isFetching || (!fieldsQuery.data && fieldsQuery.isFetching)),
    selectedRefreshing: Boolean(selected.data && (selected.isFetching || fieldsQuery.isFetching)),
    selectedNotFound:
      selected.error instanceof Error &&
      "status" in selected.error &&
      selected.error.status === 404,
    selectedError: (selected.error ?? fieldsQuery.error)?.message ?? "",
    retrySelected: () => {
      if (fieldsQuery.data) void selected.refetch();
      else void fieldsQuery.refetch();
    },
    loadEditor,
    filterCategory: (name) => {
      const next = new URLSearchParams(params);
      next.set("page", "1");
      const id = categories.find((row) => row.name === name)?.id;
      if (id) next.set("categoryId", id);
      else next.delete("categoryId");
      setParams(next, { replace: true });
    },
    categoryName: categories.find((row) => row.id === query.categoryId)?.name ?? "all",
    save: async (draft, initial, operationId) => {
      requireOwner();
      const id = initial?.id;
      const json = JSON.stringify(draft);
      let command = commands.current.get(operationId);
      if (command && (command.json !== json || command.scope !== scope))
        throw new Error(
          "A previous save is unresolved. Retry the unchanged form before making further changes.",
        );
      if (!command) {
        const existing = initial
          ? editors.current.get(`${initial.id}:${initial.version}`)
          : undefined;
        if (id && (!existing || existing.scope !== scope))
          throw new Error("Load this party again before editing.");
        const category = draft.category
          ? categories.find((item) => item.name === draft.category)
          : null;
        if (draft.category && !category) throw new Error("Choose an existing category.");
        const canAddOpening =
          !existing || (!existing.profile.openingEntry && !existing.profile.archivedAt);
        const profile = partyFormInput(
          draft,
          category?.id ?? null,
          id ?? uuidv7(),
          uuidv7(),
          canAddOpening ? uuidv7() : undefined,
        );
        const bank = partyFormBank(draft);
        command = {
          json,
          scope,
          save: createPartySave({
            profile,
            ...(existing ? { existing: existing.profile } : {}),
            bank,
            bankChanged:
              JSON.stringify(bank) !==
              JSON.stringify(existing ? partyFormBank(existing.draft) : null),
            bankMutationId: uuidv7(),
            openingMutationId: uuidv7(),
          }),
        };
        commands.current.set(operationId, command);
      }
      const result = await call((api) => command.save.save({ parties: api }));
      if (!result.bankChanged) {
        const profile = result.party;
        const bankInput = partyFormBank(draft);
        let bankDetails: Parameters<typeof partyForm>[2] = null;
        if (bankInput) {
          const { confirmAccountNumber: _confirmation, ...details } = bankInput;
          bankDetails = details;
        }
        const normalized = partyForm(
          profile,
          categories.find((item) => item.id === profile.categoryId)?.name ?? "",
          bankDetails,
        );
        editors.current.set(`${profile.id}:${profile.version}`, {
          profile,
          draft: normalized,
          scope,
        });
        cache.setQueryData([...prefix, "detail", profile.id], {
          ...row(profile),
          version: profile.version,
          details: normalized,
        });
      }
      commands.current.delete(operationId);
      toast.success("Party saved.");
      // The list can change ordering/filter membership. Plain profile edits do
      // not change ledger balances or private bank data.
      await refreshList({ detail: result.bankChanged });
    },
    restore: (id) => lifecycle(id, true),
  };
  return enabled || createEnabled
    ? {
        partyIntegration: integration,
        parties: listing.data?.parties.map(row) ?? [],
        partyCategories: categories.filter((item) => !item.archivedAt).map((item) => item.name),
        partySettings: {
          milestonesEnabled: false,
          milestoneTemplate: "thanks",
          birthdayEnabled: false,
          birthdayTemplate: "smiles",
          customFields: fields
            .filter((item) => !item.archivedAt)
            .map(({ id, name }) => ({ id, name })),
        } satisfies PartySettingsPreview,
        partySummary: {
          count: summary.data && !summary.isError && !summary.isPaused ? String(summary.data.totalParties) : "—",
          collect: summary.data && !summary.isError && !summary.isPaused ? formatINR(summary.data.toCollectPaise) : "—",
          pay: summary.data && !summary.isError && !summary.isPaused ? formatINR(summary.data.toPayPaise) : "—",
        },
        savePartyCategory: saveCategory,
        deletePartyCategory: (name: string) =>
          stable(
            `archive-category:${name}`,
            () => {
              const found = categories.find((item) => item.name === name && !item.archivedAt);
              if (!found) throw new Error("Category changed. Reload before archiving.");
              const command = { mutationId: uuidv7(), baseVersion: found.version };
              return () => call((api) => api.archiveCategory(found.id, command));
            },
            "categories",
          ),
        savePartySettings: (value: PartySettingsPreview) =>
          stable(
            `fields:${JSON.stringify(value.customFields)}`,
            () => {
              const old = fields.filter((item) => !item.archivedAt);
              const tasks = value.customFields.flatMap((field) => {
                const existing = old.find((item) => item.id === field.id);
                if (existing?.name === field.name) return [];
                const mutationId = uuidv7();
                return [
                  (api: PartyWorkspaceApi) =>
                    existing
                      ? api.renameField(field.id, {
                          mutationId,
                          baseVersion: existing.version,
                          name: field.name,
                        })
                      : api.createField({ id: field.id, mutationId, name: field.name }),
                ];
              });
              for (const field of old.filter(
                (field) => !value.customFields.some((item) => item.id === field.id),
              )) {
                const input = { mutationId: uuidv7(), baseVersion: field.version };
                tasks.push((api: PartyWorkspaceApi) => api.archiveField(field.id, input));
              }
              let index = 0;
              const definitions: PartyDefinition[] = [];
              return () =>
                tasks.length
                  ? call(async (api) => {
                      while (index < tasks.length) {
                        definitions.push((await tasks[index]!(api)).definition);
                        index++;
                      }
                      return definitions;
                    })
                  : Promise.resolve(definitions);
            },
            "fields",
          ),
        deleteParty: (id: string) => lifecycle(id, false),
      }
    : {};
}
