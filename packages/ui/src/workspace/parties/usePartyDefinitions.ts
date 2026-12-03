import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { uuidv7 } from "uuidv7";
import type { PartyWorkspaceApi } from "@pos/api-client";
import {
  partyDefinitionSchema,
  partyDefinitionResponseSchema,
  type PartyDefinition,
  type PartySettingsPreview,
} from "@pos/contracts";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { partyWorkspaceKey, type PartyWorkspaceAccess, type usePartyMutationCommands } from "./partyWorkspace.ts";

async function readDefinitions(list: PartyWorkspaceApi["listCategories"] | PartyWorkspaceApi["listFields"]) {
  const definitions: PartyDefinition[] = [];
  for (let page = 1; ; page++) {
    const result = await list({ page, perPage: 100, includeArchived: "true" });
    definitions.push(...result.definitions);
    if (definitions.length >= result.totalCount || !result.definitions.length) return definitions;
  }
}

function customFieldTasks(current: readonly PartyDefinition[], next: PartySettingsPreview["customFields"]) {
  type Task = (api: PartyWorkspaceApi) => ReturnType<PartyWorkspaceApi["createField"]>;
  const active = current.filter((field) => !field.archivedAt);
  const tasks: Task[] = [];
  for (const field of next) {
    const existing = active.find((item) => item.id === field.id);
    if (existing?.name === field.name) continue;
    const mutationId = uuidv7();
    if (existing) {
      tasks.push((api) => api.renameField(field.id, { mutationId, baseVersion: existing.version, name: field.name }));
    } else {
      tasks.push((api) => api.createField({ id: field.id, mutationId, name: field.name }));
    }
  }
  for (const field of active) {
    if (next.some((item) => item.id === field.id)) continue;
    const input = { mutationId: uuidv7(), baseVersion: field.version };
    tasks.push((api) => api.archiveField(field.id, input));
  }
  return tasks;
}

export function usePartyDefinitions(
  access: PartyWorkspaceAccess,
  {
    routeKey, onPartyRoute, onEmbeddedCreate, onReportRoute, detailId,
  }: { routeKey: string; onPartyRoute: boolean; onEmbeddedCreate: boolean; onReportRoute: boolean; detailId: string },
  runCommand: ReturnType<typeof usePartyMutationCommands>,
) {
  const cache = useQueryClient();
  const prefix = partyWorkspaceKey(access.scope);
  const [requestedFor, setRequestedFor] = useState<string | null>(null);
  const requestKey = access.scope + ":" + routeKey;
  const requested = requestedFor === requestKey;
  const loadDefinitions = () => setRequestedFor(requestKey);
  const embeddedRequested = onEmbeddedCreate && requested;

  const categoriesQuery = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "categories"],
    enabled: onPartyRoute || embeddedRequested || onReportRoute,
    retry: false,
    queryFn: () => access.read((api) => readDefinitions(api.listCategories)),
  });
  const shouldLoadFields = embeddedRequested || (onPartyRoute && (!!detailId || requested));
  const fieldsQuery = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "fields"],
    enabled: shouldLoadFields,
    retry: false,
    queryFn: () => access.read((api) => readDefinitions(api.listFields)),
  });
  const categories = categoriesQuery.data ?? [];
  const fields = fieldsQuery.data ?? [];

  function refreshDefinitions(kind: "categories" | "fields") {
    return async (result: unknown) => {
      const definitions = Array.isArray(result)
        ? partyDefinitionSchema.array().safeParse(result)
        : partyDefinitionResponseSchema.transform((response) => [response.definition]).safeParse(result);
      const queryKey = [...prefix, kind];
      if (!definitions.success || !cache.getQueryData(queryKey)) {
        await cache.invalidateQueries({ queryKey });
        return;
      }
      cache.setQueryData<PartyDefinition[]>(queryKey, (current) => {
        if (!current) return current;
        const updated = [...current];
        for (const definition of definitions.data) {
          const index = updated.findIndex((row) => row.id === definition.id);
          if (index === -1) updated.push(definition);
          else updated[index] = { ...updated[index]!, ...definition };
        }
        return updated;
      });
    };
  }

  function savePartyCategory(previous: string | null, name: string) {
    return runCommand(`categories:${previous}:${name}`, () => {
      const existing = previous === null ? undefined : categories.find((item) => item.name === previous && !item.archivedAt);
      if (previous !== null && !existing) throw new Error("Definition changed. Reload before saving.");
      const mutationId = uuidv7();
      const id = existing?.id ?? uuidv7();
      return () => access.write((api) =>
        existing
          ? api.renameCategory(id, { mutationId, baseVersion: existing.version, name })
          : api.createCategory({ id, mutationId, name }),
      );
    }, refreshDefinitions("categories"));
  }

  function deletePartyCategory(name: string) {
    return runCommand(`archive-category:${name}`, () => {
      const existing = categories.find((item) => item.name === name && !item.archivedAt);
      if (!existing) throw new Error("Category changed. Reload before archiving.");
      const command = { mutationId: uuidv7(), baseVersion: existing.version };
      return () => access.write((api) => api.archiveCategory(existing.id, command));
    }, refreshDefinitions("categories"));
  }

  function savePartySettings(value: PartySettingsPreview) {
    return runCommand(`fields:${JSON.stringify(value.customFields)}`, () => {
      const tasks = customFieldTasks(fields, value.customFields);
      const definitions: PartyDefinition[] = [];
      // Each successful step keeps its result. An interrupted save resumes at the failed request.
      return () => tasks.length ? access.write(async (api) => {
        while (definitions.length < tasks.length) {
          definitions.push((await tasks[definitions.length]!(api)).definition);
        }
        return definitions;
      }) : Promise.resolve(definitions);
    }, refreshDefinitions("fields"));
  }

  return {
    categories,
    categoriesQuery,
    fieldsQuery,
    state: {
      loadDefinitions,
      definitionsLoading: shouldLoadFields && !fieldsQuery.data && !fieldsQuery.error,
      definitionsError: fieldsQuery.error instanceof Error ? fieldsQuery.error.message : "",
      retryDefinitions: () => { void fieldsQuery.refetch(); },
    },
    settings: {
      milestonesEnabled: false,
      milestoneTemplate: "thanks",
      birthdayEnabled: false,
      birthdayTemplate: "smiles",
      customFields: fields.filter((item) => !item.archivedAt).map(({ id, name }) => ({ id, name })),
    } satisfies PartySettingsPreview,
    savePartyCategory,
    deletePartyCategory,
    savePartySettings,
  };
}
