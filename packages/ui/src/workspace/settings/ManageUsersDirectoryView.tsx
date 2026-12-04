import { Info } from "lucide-react";
import { Link, useNavigate, type To } from "react-router-dom";
import { roleSchema, USER_ROLE_CATALOG, type UserInvitation } from "@pos/contracts";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { LoadMoreButton } from "../../components/Pagination.tsx";
import { WorkspaceDirectorySearch, WorkspaceDirectorySidebar } from "../../components/WorkspaceDirectory.tsx";
import { WorkspaceFilterSelect } from "../../components/WorkspaceFilters.tsx";
import { invitationStatusLabels } from "./ManageUserInvitations.tsx";
import { ManageUsersSearch, ManageUsersTable } from "./ManageUsersLayout.tsx";
import { ManageUsersReadState } from "./ManageUsersResults.tsx";
import { userRoleLabel } from "./manageUsersData.ts";
import { directoryEntryKey, directoryEntryName, directoryStatuses, type UserDirectory, type UserDirectoryEntry } from "./manageUsersDirectory.ts";

export type DirectoryUserAction =
  | { kind: "edit" | "revoke"; id: string }
  | { kind: "edit-invitation" | "resend" | "cancel"; invitation: UserInvitation };

type DirectoryProps = {
  directory: UserDirectory;
  currentMemberId: string;
  detailHref: (entry: UserDirectoryEntry) => To;
};

export function isCurrentMember(entry: UserDirectoryEntry, currentMemberId: string) {
  return entry.kind === "member" && entry.record.id === currentMemberId;
}

export function canChangeMember(entry: UserDirectoryEntry) {
  return entry.kind === "member" && entry.record.status === "active" && entry.record.role !== "owner";
}

export function canChangeInvitation(entry: UserDirectoryEntry) {
  return entry.kind === "invitation" && (entry.record.status === "pending" || entry.record.status === "expired");
}

export function DirectoryUserStatus({ entry }: { entry: UserDirectoryEntry }) {
  const status = entry.kind === "member" && entry.record.status === "active" ? "joined" : entry.record.status;
  return <span className="manage-user-status" data-status={status}>
    {entry.kind === "invitation" ? invitationStatusLabels[entry.record.status] : status === "joined" ? "Joined" : "Revoked"}
  </span>;
}

const directoryRoles = [
  { value: "", label: "All roles" },
  ...USER_ROLE_CATALOG.map(({ id, label }) => ({ value: id, label })),
];

export function ManageUsersDirectoryFilters({ directory }: { directory: UserDirectory }) {
  return (
    <>
      <ManageUsersSearch label="Search users" placeholder="Search by User Name or Mobile Number"
        value={directory.query} onChange={directory.setQuery} />
      <WorkspaceFilterSelect label="User role filter" value={directory.role ?? ""} options={directoryRoles}
        wrapLabel={false} onChange={(value) => directory.setRole(roleSchema.safeParse(value).data)} />
      <WorkspaceFilterSelect label="User status filter" value={directory.status} options={directoryStatuses}
        wrapLabel={false} onChange={(value) => {
          const match = directoryStatuses.find((option) => option.value === value);
          if (match) directory.setStatus(match.value);
        }} />
    </>
  );
}

function DirectoryReadStates({ directory }: { directory: UserDirectory }) {
  return <>
    {directory.memberRequest && <ManageUsersReadState query={directory.memberRequest} label="users" />}
    {directory.invitationRequest && <ManageUsersReadState query={directory.invitationRequest} label="invitation statuses" />}
  </>;
}

function DirectoryFooter({ directory }: { directory: UserDirectory }) {
  const unresolved = directory.memberRequest?.isPending || directory.invitationRequest?.isPending ||
    directory.memberRequest?.isError || directory.invitationRequest?.isError;
  return <>
    {!unresolved && !directory.entries.length && <p className="manage-users-empty" role="status">No users match the current filters.</p>}
    {directory.canLoadMore && <div className="manage-users-pagination">
      {directory.moreInvitations && (directory.query.trim() || directory.role) &&
        <small>Load more to check additional invitation records.</small>}
      <LoadMoreButton className="manage-users-page-button" disabled={directory.loadingMore}
        onClick={directory.loadMore}>Load more users</LoadMoreButton>
    </div>}
  </>;
}

export function ManageUsersDirectoryTable({ directory, currentMemberId, detailHref, onAction }: DirectoryProps & {
  onAction: (action: DirectoryUserAction) => void;
}) {
  const navigate = useNavigate();
  return (
    <>
      <DirectoryReadStates directory={directory} />
      <ManageUsersTable caption="Business users" sort={directory.sort === "asc" ? "ascending" : "descending"}
        onSort={directory.toggleSort}>
        {directory.entries.map((entry) => {
          const current = isCurrentMember(entry, currentMemberId);
          const name = current ? "You" : directoryEntryName(entry);
          const href = detailHref(entry);
          return (
            <tr key={directoryEntryKey(entry)} className="manage-users-directory-row" onClick={(event) => {
              if (event.target instanceof Element && !event.target.closest("a,button")) void navigate(href);
            }}>
              <td><Link className="manage-users-name-link" to={href}>{name}</Link></td>
              <td>{entry.record.phone}</td>
              <td>
                {userRoleLabel(entry.record.role)}
                {entry.kind === "member" && entry.record.role === "staff" && entry.record.status === "active" &&
                  <Link to="/app/staff-attendance-payroll" className="manage-users-staff-link"
                    title="Open Staff Attendance" aria-label={`Open Staff Attendance for ${name}`}>
                    <Info size={13} aria-hidden="true" />
                  </Link>}
              </td>
              <td>{!current && <DirectoryUserStatus entry={entry} />}</td>
              <td>
                {entry.kind === "member" && canChangeMember(entry) && <ActionMenu label={`Actions for ${name}`} actions={[
                  { label: "Edit User", onClick: () => onAction({ kind: "edit", id: entry.record.id }) },
                  { label: "Delete User", onClick: () => onAction({ kind: "revoke", id: entry.record.id }), danger: true },
                ]} />}
                {entry.kind === "invitation" && canChangeInvitation(entry) && <ActionMenu label={`Actions for ${name}`} actions={[
                  { label: "Edit User", onClick: () => onAction({ kind: "edit-invitation", invitation: entry.record }) },
                  { label: "Renew invite link", onClick: () => onAction({ kind: "resend", invitation: entry.record }) },
                  { label: "Cancel invitation", onClick: () => onAction({ kind: "cancel", invitation: entry.record }), danger: true },
                ]} />}
              </td>
            </tr>
          );
        })}
      </ManageUsersTable>
      <DirectoryFooter directory={directory} />
    </>
  );
}

export function ManageUsersDirectorySidebar({ directory, detailHref, currentMemberId, selectedKey, selectedEntry }: DirectoryProps & {
  selectedKey: string;
  selectedEntry?: UserDirectoryEntry | undefined;
}) {
  const selectedIsListed = directory.entries.some((entry) => directoryEntryKey(entry) === selectedKey);
  const entries = !directory.query.trim() && !selectedIsListed && selectedEntry
    ? [selectedEntry, ...directory.entries] : directory.entries;
  return (
    <WorkspaceDirectorySidebar label="User directory" cardRows toolbar={
      <WorkspaceDirectorySearch label="Search by name or mobile" maxLength={100}
        value={directory.query} onChange={directory.setQuery} />
    }>
      <DirectoryReadStates directory={directory} />
      {entries.map((entry) => {
        const key = directoryEntryKey(entry);
        const current = isCurrentMember(entry, currentMemberId);
        return (
          <Link className="workspace-directory-entry" key={key} to={detailHref(entry)}
            aria-current={key === selectedKey ? "page" : undefined}>
            <span className="manage-users-directory-identity">
              <strong>{current ? "You" : directoryEntryName(entry)}</strong>
              <small>{userRoleLabel(entry.record.role)} · {entry.record.phone}</small>
            </span>
            {!current && <DirectoryUserStatus entry={entry} />}
          </Link>
        );
      })}
      <DirectoryFooter directory={directory} />
    </WorkspaceDirectorySidebar>
  );
}
