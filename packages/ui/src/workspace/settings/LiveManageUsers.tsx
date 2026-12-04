import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { Trash2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { assignableRoleSchema, type Member, type Role } from "@pos/contracts";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { Modal } from "../../components/Modal.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import AddUserDialog from "./AddUserDialog.tsx";
import { InvitationLinkDialog, ManageInvitationDialog, type InvitationDelivery } from "./ManageUserInvitations.tsx";
import { ManageUserDetail } from "./ManageUserDetail.tsx";
import { ManageUsersDirectoryFilters, ManageUsersDirectoryTable, type DirectoryUserAction } from "./ManageUsersDirectoryView.tsx";
import { ManageUsersReadState } from "./ManageUsersResults.tsx";
import { useManageUsersQuery, useManageUsersWrite, userRoleLabel, type ManageUsersIntegration } from "./manageUsersData.ts";
import { ManageUsersActions, ManageUsersCards, ManageUsersLayout, ManageUsersToolbar, useManageUsersSelection } from "./ManageUsersLayout.tsx";
import { LiveUserActivities } from "./LiveUserActivities.tsx";
import { activityDateBounds, activityPeriodLabel, defaultActivityDateRange } from "./activityDates.ts";
import { parseUserDetailSelection, useManageUsersDirectory, userDetailSearch, type UserDirectoryEntry } from "./manageUsersDirectory.ts";

type Editor = { kind: "invite" | "ca" } | DirectoryUserAction;

export function LiveManageUsers({ integration }: { integration: ManageUsersIntegration }) {
  const self = useManageUsersQuery(integration, ["self"], (client) => client.self());
  const member = self.data?.member;
  if (!self.isError && member?.role === "owner") return <OwnerManageUsers integration={integration} owner={member} />;
  return (
    <ManageUsersLayout live>
      {self.isError || !member ? <ManageUsersReadState query={self} label="your membership" /> : (
        <section className="manage-users-self" aria-label="Your business membership">
          <h2>Your business membership</h2>
          <p>{member.displayName ?? member.phone} · {userRoleLabel(member.role)}</p>
          <p>Only the business owner can manage users and view management activity.</p>
        </section>
      )}
    </ManageUsersLayout>
  );
}

function OwnerManageUsers({ integration, owner }: { integration: ManageUsersIntegration; owner: Member }) {
  const selection = useManageUsersSelection();
  const [params, setParams] = useSearchParams();
  const detail = parseUserDetailSelection(params);
  const showsDirectory = Boolean(detail) || !selection.activitiesSelected;
  const directory = useManageUsersDirectory(integration, showsDirectory);
  const [dateRange, setDateRange] = useState(defaultActivityDateRange);
  const bounds = activityDateBounds(dateRange);
  const summary = useManageUsersQuery(integration, ["summary"], (client) => client.summary(), { enabled: !detail });
  const stats = useManageUsersQuery(integration, ["activityCount", bounds], (client) => client.activityStats(bounds), { enabled: !detail });
  const roles = useManageUsersQuery(integration, ["roles"], (client) => client.roles(), { enabled: showsDirectory });
  const assignableRoles = roles.data?.roles.filter((option) => option.assignable) ?? [];
  const accountantRole = assignableRoles.find((option) => option.id === "accountant");
  const write = useManageUsersWrite(integration);
  const [delivery, setDelivery] = useState<InvitationDelivery | null>(null);
  const [selectedEditor, setEditor] = useState<Editor | null>(null);
  const caRequested = showsDirectory && params.get("invite") === "ca";
  const editor = selectedEditor ?? (caRequested ? { kind: "ca" } as const : null);
  const users = summary.data && summary.data.activeMembers + summary.data.pendingInvitations;
  const addActions = {
    disabled: !assignableRoles.length,
    onAddCA: accountantRole ? () => setEditor({ kind: "ca" }) : undefined,
    onAddUser: () => setEditor({ kind: "invite" }),
  };
  const detailHref = (entry: UserDirectoryEntry) => ({ search: userDetailSearch(params, entry).toString() });

  function closeEditor() {
    setEditor(null);
    if (caRequested) {
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete("invite");
        return next;
      }, { replace: true });
    }
  }

  return (
    <ManageUsersLayout live detail={detail ? {
      backHref: { search: userDetailSearch(params).toString() },
      actions: <ManageUsersActions {...addActions} />,
    } : undefined}>
      {detail ? <>
        {roles.isError && <ManageUsersReadState query={roles} label="user roles" />}
        <ManageUserDetail integration={integration} directory={directory} selection={detail}
          currentMemberId={owner.id} detailHref={detailHref} onAction={setEditor} />
      </> : (
        <ManageUsersCards {...selection} users={users} activities={stats.data?.totalCount}
          activityPeriod={activityPeriodLabel(dateRange.period)}>
          {summary.isError && <ManageUsersReadState query={summary} label="user counts" />}
          {stats.isError && <ManageUsersReadState query={stats} label="activity counts" />}
          {selection.activitiesSelected
            ? <LiveUserActivities integration={integration} currentUserId={owner.userId}
              dateRange={dateRange} dateBounds={bounds} onDateRangeChange={setDateRange} />
            : <>
              <ManageUsersToolbar {...addActions}>
                <ManageUsersDirectoryFilters directory={directory} />
              </ManageUsersToolbar>
              {roles.isError && <ManageUsersReadState query={roles} label="user roles" />}
              <ManageUsersDirectoryTable directory={directory} currentMemberId={owner.id}
                detailHref={detailHref} onAction={setEditor} />
            </>}
        </ManageUsersCards>
      )}
      {editor && (editor.kind === "edit" || editor.kind === "revoke") &&
        <LiveMemberDialog integration={integration} id={editor.id} kind={editor.kind}
          roles={assignableRoles} onClose={closeEditor} />}
      {editor?.kind === "edit-invitation" && (
        <AddUserDialog businessName={integration.businessName} onClose={closeEditor}
          live={{ roles: [{ id: editor.invitation.role, label: userRoleLabel(editor.invitation.role) }] }}
          editingUser={{ name: editor.invitation.displayName, phone: editor.invitation.phone, roleLabel: editor.invitation.role }} />
      )}
      {editor && (editor.kind === "invite" || (editor.kind === "ca" && accountantRole)) && (
        <AddUserDialog businessName={integration.businessName} live={{ roles: assignableRoles }}
          caRole={editor.kind === "ca" ? accountantRole : undefined}
          onClose={closeEditor} onSave={async (draft, identity) => {
            setDelivery(await write((client) => client.invite({
              ...identity, displayName: draft.name, phone: draft.phone, email: draft.email,
              role: assignableRoleSchema.parse(draft.role),
            })));
            return true;
          }} />
      )}
      {editor && (editor.kind === "resend" || editor.kind === "cancel") &&
        <ManageInvitationDialog integration={integration} invitation={editor.invitation} kind={editor.kind}
          onClose={closeEditor} onComplete={(nextDelivery) => {
            closeEditor();
            if (nextDelivery) setDelivery(nextDelivery);
            if (detail?.kind === "invitation" && detail.id === editor.invitation.id &&
              (editor.kind === "cancel" || editor.invitation.status === "expired")) {
              setParams((current) => userDetailSearch(current), { replace: true });
            }
          }} />}
      {delivery && <InvitationLinkDialog invitation={delivery.invitation}
        link={integration.invitationLink(delivery.invitation.id, delivery.delivery.token)} onClose={() => setDelivery(null)} />}
    </ManageUsersLayout>
  );
}

function LiveMemberDialog({ integration, id, kind, roles, onClose }: {
  integration: ManageUsersIntegration;
  id: string;
  kind: "edit" | "revoke";
  roles: readonly { id: Role; label: string }[];
  onClose: () => void;
}) {
  const details = useManageUsersQuery(integration, ["member", id], (client) => client.get(id), { staleTime: 0 });
  const write = useManageUsersWrite(integration);
  const action = useUIAction();
  const [revocation] = useState(() => ({ mutationId: uuidv7() }));
  const [openedMember, setOpenedMember] = useState<Member>();
  const title = kind === "edit" ? "Edit User" : "Delete User";
  if (!openedMember && !details.isFetching && !details.isError && details.data) setOpenedMember(details.data.member);
  if (!openedMember) {
    return <Modal title={title} className="add-user-dialog" onClose={onClose}>
      <ManageUsersReadState query={{ ...details, isPending: details.isFetching || details.isPending }} label="user details" />
    </Modal>;
  }
  if (openedMember.status !== "active" || openedMember.role === "owner") {
    return <Modal title={title} className="add-user-dialog" onClose={onClose}>
      <p className="manage-users-empty">Changes are unavailable for this membership.</p>
    </Modal>;
  }
  const memberName = openedMember.displayName ?? openedMember.phone;
  if (kind === "revoke") {
    return <ConfirmationDialog title="Are you sure you want to delete this role?"
      description={`This revokes business access for ${memberName} (${userRoleLabel(openedMember.role)}) and keeps their activity history.`}
      icon={<Trash2 size={56} strokeWidth={1.8} />} pending={action.pending} confirmLabel="Yes, Delete"
      onClose={() => { if (!action.pending) onClose(); }}
      onConfirm={() => { void action.run(async () => {
        await write((client) => client.revoke(id, {
          mutationId: revocation.mutationId, baseVersion: openedMember.version,
        }));
        onClose();
        return true;
      }, revocation); }} />;
  }
  return <AddUserDialog businessName={integration.businessName} onClose={onClose} live={{ roles }}
    editingUser={{ name: memberName, phone: openedMember.phone, roleLabel: openedMember.role }}
    onSave={async (draft, { mutationId }) => {
      const role = assignableRoleSchema.parse(draft.role);
      if (role !== openedMember.role) {
        await write((client) => client.patch(id, { mutationId, baseVersion: openedMember.version, changes: { role } }));
      }
      return true;
    }} />;
}
