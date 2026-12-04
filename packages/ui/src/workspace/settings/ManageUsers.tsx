import { lazy, Suspense, useState } from "react";
import { Trash2 } from "lucide-react";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { LoadingSpinner } from "../../components/AsyncState.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { PREVIEW_ACCOUNTANT_ROLE } from "../../referenceUserRoles.ts";
import type { WorkspaceUser } from "../types.ts";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import AddUserDialog from "./AddUserDialog.tsx";
import UserActivities from "./UserActivities.tsx";
import type { ManageUsersIntegration } from "./manageUsersData.ts";
import { activityDateBounds, activityInRange, activityPeriodLabel, defaultActivityDateRange } from "./activityDates.ts";
import {
  ManageUsersCards, ManageUsersLayout, ManageUsersSearch, ManageUsersTable,
  ManageUsersToolbar, useManageUsersSelection,
} from "./ManageUsersLayout.tsx";

const LiveManageUsers = lazy(() => import("./LiveManageUsers.tsx").then((module) => ({ default: module.LiveManageUsers })));

export default function ManageUsersView({ integration }: { integration?: ManageUsersIntegration } = {}) {
  return integration
    ? <Suspense fallback={<LoadingSpinner label="Loading Manage Users" />}>
      <LiveManageUsers integration={integration} key={integration.scope} />
    </Suspense>
    : <PreviewManageUsers />;
}

function PreviewManageUsers() {
  const workspace = useWorkspaceUI();
  const { activitiesSelected, selectView } = useManageUsersSelection();
  const [query, setQuery] = useState("");
  const [dateRange, setDateRange] = useState(defaultActivityDateRange);
  const [sort, setSort] = useState<"none" | "ascending" | "descending">("none");
  const [editor, setEditor] = useState<"new" | "ca" | WorkspaceUser | null>(null);
  const [deleting, setDeleting] = useState<WorkspaceUser | null>(null);
  const deletion = useUIAction();
  const { users } = workspace;
  const activityBounds = activityDateBounds(dateRange);
  const activityCount = workspace.activities.filter((activity) => activityInRange(activity.at, activityBounds)).length;
  const filtered = users.filter((user) =>
    `${user.name} ${user.phone} ${user.roleLabel} ${user.status}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const visible = sort === "none" ? filtered : [...filtered].sort(
    (first, second) => first.name.localeCompare(second.name) * (sort === "ascending" ? 1 : -1),
  );
  const search = (
    <ManageUsersSearch key={String(activitiesSelected)} value={query} onChange={setQuery}
      label={activitiesSelected ? "Search activities" : "Search users"}
      placeholder={activitiesSelected ? "Search activities" : "Search name, mobile or role"} />
  );

  return (
    <ManageUsersLayout preview={workspace.preview}>
      <ManageUsersCards activitiesSelected={activitiesSelected} selectView={(selected) => {
        setQuery("");
        selectView(selected);
      }} users={users.length} activities={activityCount} activityPeriod={activityPeriodLabel(dateRange.period)}>
        {activitiesSelected ? <UserActivities query={query} users={users} searchControl={search}
          dateRange={dateRange} dateBounds={activityBounds} onDateRangeChange={setDateRange} /> : <>
          <ManageUsersToolbar onAddCA={() => setEditor("ca")} onAddUser={() => setEditor("new")}>
            {search}
          </ManageUsersToolbar>
          <ManageUsersTable caption="Sample business users" sort={sort}
            onSort={() => setSort((current) => current === "ascending" ? "descending" : "ascending")}
            afterTable={!visible.length && <p className="manage-users-empty" role="status">No users found. Try a different search.</p>}>
            {visible.map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td><td>{user.phone}</td><td>{user.roleLabel}</td>
                <td>{user.status && <span className="manage-users-joined">{user.status}</span>}</td>
                <td>{!user.admin && <ActionMenu label={`Actions for ${user.name}`} actions={[
                  { label: "Edit User", onClick: () => setEditor(user) },
                  { label: "Delete User", onClick: () => setDeleting(user), danger: true },
                ]} />}</td>
              </tr>
            ))}
          </ManageUsersTable>
        </>}
      </ManageUsersCards>
      {editor && <AddUserDialog businessName={workspace.saved?.draft.name ?? workspace.currentUser?.name ?? "My Business"}
        editingUser={typeof editor === "string" ? undefined : editor}
        caRole={editor === "ca" ? PREVIEW_ACCOUNTANT_ROLE : undefined}
        onClose={() => setEditor(null)} onSave={async (draft) => {
          const user = { name: draft.name, phone: draft.phone, roleLabel: draft.role };
          const creating = typeof editor === "string";
          const saved = creating ? await workspace.addUser(user) : await workspace.updateUser(editor.id, user);
          if (saved === false) return false;
          if (creating) setQuery("");
          return true;
        }} />}
      {deleting && <ConfirmationDialog title="Are you sure you want to delete this role?"
        description="Once deleted, user will not be able to access your business"
        icon={<Trash2 size={56} strokeWidth={1.8} />} pending={deletion.pending} confirmLabel="Yes, Delete"
        onClose={() => { if (!deletion.pending) setDeleting(null); }}
        onConfirm={() => { void deletion.run(async () => {
          if (await workspace.deleteUser(deleting.id) === false) return false;
          setDeleting(null);
          return true;
        }, deleting); }} />}
    </ManageUsersLayout>
  );
}
