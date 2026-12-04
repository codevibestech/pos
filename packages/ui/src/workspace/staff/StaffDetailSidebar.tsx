import { Button } from "../../components/Button.tsx";
import { LoadMoreButton } from "../../components/Pagination.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceDirectorySidebar } from "../../components/WorkspaceDirectory.tsx";
import { StaffBalance } from "./StaffBalance.tsx";
import type { StaffRow } from "./staffAttendanceModel.ts";

export function StaffDetailSidebar({ staff, selectedId, balance, onSelect, onAdd, pagination }: {
  staff: readonly StaffRow[];
  selectedId: string;
  balance: (row: StaffRow) => number | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  pagination: { load: () => void; pending: boolean } | undefined;
}) {
  return (
    <WorkspaceDirectorySidebar label="Staff directory" toolbar={
      <WorkspaceHeader title="Staff" titleLevel={2} className="staff-directory-heading" actions={
        <Button type="button" onClick={onAdd}>
          + Add Staff
        </Button>
      } />
    }>
      {staff.map((row) => (
        <Button
          className="workspace-directory-entry staff-directory-entry"
          type="button"
          key={row.id}
          aria-current={row.id === selectedId ? "true" : undefined}
          onClick={() => onSelect(row.id)}
        >
          <span>
            {row.name}
            {!row.active && " · Inactive"}
          </span>
          <strong><StaffBalance balancePaise={balance(row)} /></strong>
        </Button>
      ))}
      {pagination && <LoadMoreButton disabled={pagination.pending} onClick={pagination.load} />}
    </WorkspaceDirectorySidebar>
  );
}
