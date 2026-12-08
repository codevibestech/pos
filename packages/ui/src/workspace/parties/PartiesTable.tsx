import { LocalRecordSyncStatus } from '../sync/LocalChangeIndicators.tsx';
import { Button } from "../../components/Button.tsx";
import { ArrowDownLeft, ArrowUpDown, ArrowUpRight, Search, Users } from "lucide-react";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { AsyncError, TableSkeletonRows } from "../../components/AsyncState.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { PagePagination } from "../../components/Pagination.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import type { PartyRow } from "../types.ts";
import type { PartyIntegration } from "./PartyIntegration.ts";

type PartyTableProps = {
  rows: readonly PartyRow[];
  totalParties: number;
  live: PartyIntegration | undefined;
  descending: boolean;
  canOpenRow: boolean;
  onToggleNameSort: () => void;
  onOpen: (party: PartyRow) => void;
  onEdit: (party: PartyRow) => void;
  onRestore: (party: PartyRow) => void;
  onRemove: (party: PartyRow) => void;
  onCreate: () => void;
  onClearFilters: () => void;
};

export function PartiesTable({
  rows, totalParties, live, descending, canOpenRow, onToggleNameSort, onOpen, onEdit, onRestore, onRemove, onCreate, onClearFilters,
}: PartyTableProps) {
  const query = live?.query;
  const sortDirection = query?.sortOrder === "desc" ? "descending" : "ascending";
  const nameSort = query ? (query.sortBy === "name" ? sortDirection : "none") : (descending ? "descending" : "ascending");
  const emptyBusiness = live?.total === 0 && query?.page === 1 &&
    !query.search && !query.type && !query.categoryId && !query.balanceDirection;

  function emptyState() {
    if (live?.loading || live?.error || rows.length > 0) return null;
    if (emptyBusiness) {
      return (
        <div className="parties-no-results" role="status">
          <Users size={26} /><h2>No parties yet</h2>
          {live?.canWrite && <Button type="button" onClick={onCreate}>Add Party</Button>}
        </div>
      );
    }
    return (
      <div className="parties-no-results" role="status">
        <Search size={26} /><h2>No matching parties</h2><p>Try a different search or filter.</p>
        <Button type="button" onClick={onClearFilters}>Clear filters</Button>
      </div>
    );
  }

  return (
    <>
      <WorkspaceTable
        className="parties-table-scroll"
        label="Parties table, scroll for more rows and columns"
        tableClassName="parties-table"
        caption="Business parties"
        busy={live?.loading}
        header={
          <tr>
            <th scope="col" aria-sort={nameSort}>
              <Button type="button" onClick={onToggleNameSort}>Party Name<ArrowUpDown size={15} /></Button>
            </th>
            <th scope="col">Category</th>
            <th scope="col">Mobile Number</th>
            <th scope="col">Party type</th>
            <th scope="col" aria-sort={query?.sortBy === "balance" ? sortDirection : "none"}>
              {live ? (
                <Button type="button" title="Sort by signed balance: payables first in ascending order, receivables first in descending order."
                  onClick={() => live.setQuery({
                    sortBy: "balance",
                    sortOrder: query?.sortBy === "balance" && query.sortOrder === "asc" ? "desc" : "asc",
                  })}>
                  Balance<ArrowUpDown size={15} />
                </Button>
              ) : "Balance"}
            </th>
            <th scope="col"><span className="sr-only">Actions</span></th>
          </tr>
        }
        afterTable={(
          <>
            {live?.error && !live.loading && <AsyncError title={live.error} onRetry={live.retry} />}
            {emptyState()}
          </>
        )}
      >
        {live?.loading ? <TableSkeletonRows columns={6} /> : rows.map((party) => (
          <PartyTableRow key={party.id} party={party} canOpenRow={canOpenRow} canWrite={!live || live.canWrite}
            live={!!live} onOpen={onOpen} onEdit={onEdit} onRestore={onRestore} onRemove={onRemove} />
        ))}
      </WorkspaceTable>
      <footer className={`parties-footer ${live ? "parties-footer-live" : ""}`}>
        {live?.loading
          ? <span className="sr-only" role="status">Loading parties</span>
          : !live?.error && <>Showing {rows.length} of {live?.total ?? totalParties} parties</>}
        {live && (
          <>
            <PagePagination page={live.query.page} pageInfo={{ perPage: live.query.perPage, totalCount: live.total }}
              onPageChange={(page) => live.setQuery({ page })} status={` Page ${live.query.page} `} />
            <label>
              <FormInput type="checkbox" checked={live.query.includeArchived === "true"}
                onChange={(event) => live.setQuery({ includeArchived: event.target.checked ? "true" : "false" })} />
              Include archived
            </label>
          </>
        )}
      </footer>
    </>
  );
}

function PartyTableRow({ party, canOpenRow, canWrite, live, onOpen, onEdit, onRestore, onRemove }: {
  party: PartyRow;
  canOpenRow: boolean;
  canWrite: boolean;
  live: boolean;
  onOpen: PartyTableProps["onOpen"];
  onEdit: PartyTableProps["onEdit"];
  onRestore: PartyTableProps["onRestore"];
  onRemove: PartyTableProps["onRemove"];
}) {
  return (
    <tr
      className={canOpenRow ? "parties-clickable-row" : undefined}
      tabIndex={canOpenRow ? 0 : undefined}
      aria-label={canOpenRow ? `Open ${party.name}` : undefined}
      onClick={(event) => {
        if (canOpenRow && !(event.target instanceof Element && event.target.closest("button,a,input,select"))) onOpen(party);
      }}
      onKeyDown={(event) => {
        if (canOpenRow && event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          onOpen(party);
        }
      }}
    >
      <td><Button type="button" onClick={() => onOpen(party)} className="parties-name">{party.name}</Button><LocalRecordSyncStatus entity="party" id={party.id}/></td>
      <td>{party.category || "—"}</td>
      <td>{party.phone || "—"}</td>
      <td>{party.type}</td>
      <td>
        {party.displayBalance === "—" ? <span title="Balance unavailable">—</span> : (
          <span className={`parties-balance parties-balance-${party.direction}`}>
            {party.direction === "collect" && <ArrowDownLeft aria-label="To collect" size={17} />}
            {party.direction === "pay" && <ArrowUpRight aria-label="To pay" size={17} />}
            ₹ {party.displayBalance}
          </span>
        )}
      </td>
      <td>
        {canWrite && <ActionMenu label={`Actions for ${party.name}`} actions={[
          ...(!party.archived ? [{ label: "Edit", onClick: () => onEdit(party) }] : []),
          party.archived && live
            ? { label: "Restore", onClick: () => onRestore(party) }
            : { label: live ? "Archive" : "Delete", danger: true, onClick: () => onRemove(party) },
        ]} />}
      </td>
    </tr>
  );
}
