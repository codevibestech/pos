import { useId, type ReactNode } from "react";
import { CalendarDays, Clipboard, ClipboardList, Pencil, Trash2, UserRound, Wallet } from "lucide-react";
import { Link, type To } from "react-router-dom";
import { Button, IconButton } from "../../components/Button.tsx";
import { Switch } from "../../components/Switch.tsx";
import { WorkspaceDirectoryLayout } from "../../components/WorkspaceDirectory.tsx";
import { WorkspaceDetailCard, WorkspaceDetailValues } from "../../components/WorkspaceDetailCard.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { ManageUsersDirectorySidebar, DirectoryUserStatus, canChangeInvitation, canChangeMember, type DirectoryUserAction } from "./ManageUsersDirectoryView.tsx";
import { ManageUsersReadState, manageUsersTimestamp } from "./ManageUsersResults.tsx";
import { useManageUsersQuery, userRoleLabel, type ManageUsersIntegration } from "./manageUsersData.ts";
import { directoryEntryName, type UserDetailSelection, type UserDirectory, type UserDirectoryEntry } from "./manageUsersDirectory.ts";

export function ManageUserDetail({ integration, directory, selection, currentMemberId, detailHref, onAction }: {
  integration: ManageUsersIntegration;
  directory: UserDirectory;
  selection: UserDetailSelection;
  currentMemberId: string;
  detailHref: (entry: UserDirectoryEntry) => To;
  onAction: (action: DirectoryUserAction) => void;
}) {
  const memberId = selection.kind === "member" ? selection.id : "";
  const listed = selection.kind === "invitation"
    ? directory.invitationEntries.find((entry) => entry.record.id === selection.id)
    : undefined;
  const invitationPage = selection.kind === "invitation" ? selection.listPage : 1;
  const invitationStatus = selection.kind === "invitation" ? selection.listStatus : "pending";
  const directoryInvitationRequest = directory.invitationStatus === invitationStatus ? directory.invitationRequest : null;
  const usesDirectoryPage = directoryInvitationRequest && (
    (invitationPage === 1 && !directoryInvitationRequest.data) ||
    directoryInvitationRequest.data?.pages.some((page) => page.page === invitationPage)
  );
  const member = useManageUsersQuery(integration, ["member", memberId], (client) => client.get(memberId), {
    enabled: selection.kind === "member",
  });
  const invitationPageQuery = useManageUsersQuery(integration, ["invitation-page", invitationPage, invitationStatus],
    (client) => client.invitations({ status: invitationStatus, page: invitationPage }),
    { enabled: selection.kind === "invitation" && !listed && !usesDirectoryPage });
  const invitation = selection.kind === "invitation"
    ? invitationPageQuery.data?.invitations.find((record) => record.id === selection.id) : undefined;
  const entry: UserDirectoryEntry | undefined = selection.kind === "member"
    ? member.data && { kind: "member", record: member.data.member }
    : listed ?? (invitation && { kind: "invitation", record: invitation, listPage: invitationPage, listStatus: invitationStatus });
  const request = selection.kind === "member" ? member : usesDirectoryPage && directoryInvitationRequest
    ? directoryInvitationRequest : invitationPageQuery;

  return (
    <WorkspaceDirectoryLayout contentLabel="User details" contentClassName="workspace-record-content manage-user-content" sidebar={
      <ManageUsersDirectorySidebar directory={directory} currentMemberId={currentMemberId} detailHref={detailHref}
        selectedKey={`${selection.kind}:${selection.id}`} selectedEntry={entry} />
    }>
      {!entry && <ManageUsersReadState query={request} label="user details" />}
      {entry ? <UserAccessDetails entry={entry} onAction={onAction} />
        : !request.isPending && !request.isError && (
          <p className="manage-users-empty" role="status">This user record moved. Select another entry or reopen it from the user list.</p>
        )}
    </WorkspaceDirectoryLayout>
  );
}

function UserAccessDetails({ entry, onAction }: {
  entry: UserDirectoryEntry;
  onAction: (action: DirectoryUserAction) => void;
}) {
  const staff = entry.record.role === "staff";
  const active = entry.kind === "member" && entry.record.status === "active";
  const editAction: DirectoryUserAction | undefined = entry.kind === "member" && canChangeMember(entry)
    ? { kind: "edit", id: entry.record.id }
    : entry.kind === "invitation" && canChangeInvitation(entry)
      ? { kind: "edit-invitation", invitation: entry.record }
      : undefined;
  return (
    <>
      <WorkspaceHeader className="workspace-record-header" headingClassName="manage-user-detail-identity"
        titleLevel={2} title={directoryEntryName(entry)} badge={<DirectoryUserStatus entry={entry} />}
        actionsClassName="workspace-record-actions" actions={<>
          {staff && active && <Button type="button" variant="neutral" disabled aria-describedby="staff-app-unavailable">
            <Clipboard size={15} aria-hidden="true" /> Get Staff App link
          </Button>}
          {editAction && (
            <Button type="button" variant="neutral" onClick={() => onAction(editAction)}>
              <Pencil size={15} aria-hidden="true" /> Edit
            </Button>
          )}
          {entry.kind === "member" && canChangeMember(entry) && (
            <IconButton type="button" variant="neutral" aria-label="Revoke access" title="Revoke business access"
              onClick={() => onAction({ kind: "revoke", id: entry.record.id })}><Trash2 size={16} /></IconButton>
          )}
          {entry.kind === "invitation" && canChangeInvitation(entry) && <>
            <Button type="button" variant="neutral" onClick={() => onAction({ kind: "resend", invitation: entry.record })}>
              Renew invite link
            </Button>
            <Button type="button" variant="neutral" onClick={() => onAction({ kind: "cancel", invitation: entry.record })}>
              Cancel invitation
            </Button>
          </>}
        </>} />
      <div className="workspace-detail-columns">
        <div>
          <WorkspaceDetailCard title="Role and Access" titleLevel={3} icon={<UserRound size={17} />} label="Role and Access">
            <WorkspaceDetailValues columns={1} items={[
              ["Role", userRoleLabel(entry.record.role)],
              ["Mobile Number", entry.record.phone],
              ...(entry.record.email ? [["Email", entry.record.email] as const] : []),
              ...(entry.kind === "invitation" ? [["Invitation expiry", manageUsersTimestamp(entry.record.expiresAt)] as const] : []),
              ...(staff ? [
                ["Staff App", <span id="staff-app-unavailable">Staff App access and links are unavailable.</span>],
                ["Attendance & Payroll", <>
                  {active && <Link className="manage-users-name-link" to="/app/staff-attendance-payroll">Open Staff Attendance</Link>}
                  <p>{active ? "Payroll and payslips are unavailable." : "Attendance access requires an active Staff membership."}</p>
                </>],
              ] as const : []),
            ]} />
          </WorkspaceDetailCard>
          {staff && <UnavailableSwitchCard icon={<Wallet size={17} />} title="Collect payment"
            label="Collections" description="Staff App payment recording and approval are unavailable." />}
        </div>
        {staff && <div>
          <UnavailableSwitchCard icon={<CalendarDays size={17} />} title="Attendance & location"
            label="Geo-tracking" description="Location capture for Staff App attendance is unavailable." />
          <UnavailableSwitchCard icon={<ClipboardList size={17} />} title="Orders"
            label="Order-taking" description="Staff App order capture and review are unavailable." />
        </div>}
      </div>
    </>
  );
}

function UnavailableSwitchCard({ title, icon, label, description }: {
  title: string;
  icon: ReactNode;
  label: string;
  description: string;
}) {
  const descriptionId = useId();
  return (
    <WorkspaceDetailCard title={title} titleLevel={3} icon={icon} label={title}>
      <div className="manage-user-unavailable">
        <label><span>{label}</span><Switch disabled aria-describedby={descriptionId} /></label>
        <p id={descriptionId}>{description}</p>
      </div>
    </WorkspaceDetailCard>
  );
}
