import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { partiesQuerySchema, type PartiesQuery, type PartyDefinition, type PartyProfile } from "@pos/contracts";
import { formatINR } from "@pos/domain";
import type { PartyRow } from "../types.ts";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { partyCategoryName, partyWorkspaceKey, type PartyWorkspaceAccess } from "./partyWorkspace.ts";

const listFilterKeys = [
  "page", "search", "categoryId", "type", "sortBy", "sortOrder", "includeArchived", "balanceDirection", "asOfDate",
] as const;

export type PartyRowSource = Pick<PartyProfile, "id" | "name" | "phone" | "type" | "categoryId" | "archivedAt"> & {
  balancePaise?: number | undefined;
};

export function usePartyListing(
  access: PartyWorkspaceAccess,
  enabled: boolean,
  categories: readonly PartyDefinition[],
) {
  const [params, setParams] = useSearchParams();
  const rawFilters = Object.fromEntries(
    listFilterKeys.filter((key) => params.has(key)).map((key) => [key, params.get(key)]),
  );
  const parsed = partiesQuerySchema.safeParse(rawFilters);
  const query = parsed.success ? parsed.data : partiesQuerySchema.parse({});
  const [search, setSearch] = useState(query.search);
  const prefix = partyWorkspaceKey(access.scope);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.search), 250);
    return () => clearTimeout(timer);
  }, [query.search]);

  const listQuery = { ...query, search, includeBalance: "true" } as const;
  const listing = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "list", listQuery],
    enabled,
    retry: false,
    queryFn: () => access.read((api) => api.list(listQuery)),
  });
  const summary = useQuery({
    ...workspaceReadPolicy,
    queryKey: [...prefix, "summary", query.asOfDate ?? "today"],
    enabled,
    queryFn: () => access.read((api) => api.summary(query.asOfDate ? { asOfDate: query.asOfDate } : {})),
  });

  function setQuery(changes: Partial<PartiesQuery>) {
    const next = new URLSearchParams(params);
    next.set("page", "1");
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    setParams(next, { replace: true });
  }

  function toRow(profile: PartyRowSource): PartyRow {
    const balance = profile.balancePaise ?? listing.data?.parties.find((row) => row.id === profile.id)?.balancePaise;
    return {
      id: profile.id,
      name: profile.name,
      phone: profile.phone ?? "",
      type: profile.type === "customer" ? "Customer" : "Supplier",
      category: partyCategoryName(categories, profile.categoryId) ?? "",
      direction: balance === undefined || balance === 0 ? "settled" : balance > 0 ? "collect" : "pay",
      displayBalance: balance === undefined ? "—" : formatINR(Math.abs(balance)).slice(1),
      ...(balance === undefined ? {} : { balancePaise: balance }),
      archived: !!profile.archivedAt,
    };
  }

  const showSummary = summary.data && !summary.isError && !summary.isPaused ? summary.data : undefined;
  return {
    listing,
    toRow,
    state: {
      query,
      setQuery,
      filterCategory: (name: string) => setQuery({ categoryId: categories.find((category) => category.name === name)?.id }),
      categoryName: partyCategoryName(categories, query.categoryId) ?? "all",
      total: listing.data?.totalCount ?? 0,
      loading: parsed.success && listing.isFetching && !listing.data,
      refreshing: Boolean(listing.data && listing.isFetching),
      error: !parsed.success
        ? "Invalid party filters. Clear the URL filters and retry."
        : listing.error || listing.isPaused ? "Could not load parties." : "",
      summaryLoading: summary.isFetching && !summary.data,
      summaryRefreshing: Boolean(summary.data && summary.isFetching),
      summaryError: summary.isError || summary.isPaused ? "Could not load business-wide party totals." : "",
      retrySummary: () => { void summary.refetch(); },
    },
    totals: {
      count: showSummary ? String(showSummary.totalParties) : "—",
      collect: showSummary ? formatINR(showSummary.toCollectPaise) : "—",
      pay: showSummary ? formatINR(showSummary.toPayPaise) : "—",
    },
  };
}
