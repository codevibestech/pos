import { Button } from "../../components/Button.tsx";
import { useCallback, useEffect, useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { PartiesQuery, PartiesResponse } from "@pos/contracts";
import { SearchSelect } from "../../components/SearchSelect.tsx";
import { workspaceReadPolicy } from "../readPolicy.ts";

/** Scoped, paged lookup of existing Parties; selection retains identity and display snapshot. */
export function PartySelector({
  scope,
  loadParties,
  selected,
  onChange,
}: {
  scope: string;
  loadParties?: ((query: PartiesQuery) => Promise<PartiesResponse>) | undefined;
  selected: { id: string; name: string } | null;
  onChange: (party: { id: string; name: string } | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim().slice(0, 200)), 200);
    return () => clearTimeout(timer);
  }, [search]);
  const onOpen = useCallback((value: boolean) => {
    setOpen(value);
    if (!value) setSearch("");
  }, []);
  const result = useInfiniteQuery({
    ...workspaceReadPolicy,
    queryKey: ["parties", scope, "selector", query],
    enabled: open && !!loadParties,
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      loadParties!({
        page: pageParam,
        perPage: 25,
        includeArchived: "false",
        ...(query ? { search: query } : {}),
      }),
    getNextPageParam: (last) =>
      last.page * last.perPage < last.totalCount ? last.page + 1 : undefined,
  });
  const rows =
    result.data?.pages.flatMap((page) => page.parties).filter((row) => row.archivedAt === null) ??
    [];
  const choices = [
    ...new Map(
      rows.map((row) => [row.id, { id: row.id, name: row.name, phone: row.phone }]),
    ).values(),
  ];
  const options = choices.map((row) => ({
    id: row.id,
    label: row.name,
    searchText: `${row.name} ${row.phone ?? ""}`,
  }));
  if (selected && !open && !options.some((row) => row.id === selected.id))
    options.unshift({ id: selected.id, label: selected.name, searchText: selected.name });
  return (
    <div className="expense-party-selector">
      <SearchSelect
        label="Select Party"
        persistentLabel
        placeholder="Search Party"
        clearOnSearch={false}
        menuHeight={280}
        value={selected?.id ?? ""}
        options={options}
        onChange={(id) => {
          const row = choices.find((party) => party.id === id);
          if (row) onChange(row);
        }}
        onSearchChange={setSearch}
        onOpenChange={onOpen}
        loading={!!loadParties && (result.isFetching || search.trim().slice(0, 200) !== query)}
        error={
          !loadParties
            ? "Party list is not connected."
            : result.isError
              ? "Could not load parties."
              : ""
        }
        onRetry={() => void result.refetch()}
        onLoadMore={result.hasNextPage ? () => void result.fetchNextPage() : undefined}
      />
      {selected && (
        <Button type="button" className="expense-link" onClick={() => onChange(null)}>
          Clear party
        </Button>
      )}
    </div>
  );
}
