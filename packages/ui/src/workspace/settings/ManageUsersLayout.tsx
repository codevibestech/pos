import { useRef, useState, type ReactNode } from "react";
import { useSearchParams, type To } from "react-router-dom";
import { Activity, ArrowDownUp, CircleHelp, Search, Users, X } from "lucide-react";
import { Button, IconButton } from "../../components/Button.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { UserRolesDialog } from "../../components/UserRolesDialog.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceTabGroup, WorkspaceTabPanel } from "../../components/WorkspaceTabs.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import "./manage-users.css";

export function useManageUsersSelection() {
  const [params, setParams] = useSearchParams();
  return {
    activitiesSelected: params.get("selected") === "user_activity",
    selectView(activities: boolean) {
      setParams((current) => {
        const next = new URLSearchParams(current);
        if (activities) next.set("selected", "user_activity");
        else next.delete("selected");
        return next;
      });
    },
  };
}

export function ManageUsersLayout({ preview, live, detail, children }: {
  preview?: boolean;
  live?: boolean;
  detail?: { backHref: To; actions: ReactNode } | undefined;
  children: ReactNode;
}) {
  const [rolesOpen, setRolesOpen] = useState(false);
  return (
    <section className={detail ? "manage-users manage-users--detail" : "manage-users"} aria-labelledby="manage-users-title">
      <WorkspaceHeader
        className="manage-users-header"
        headingClassName="manage-users-heading"
        titleId="manage-users-title"
        title={detail ? "Manage User" : "Manage Users"}
        leading={detail && <WorkspaceBackButton className="manage-users-back" to={detail.backHref} label="Back to Manage Users" />}
        badge={preview && <span>Preview</span>}
        actionsClassName="manage-users-header-tools"
        actions={<>
          {detail?.actions}
          <div className="manage-users-role-help">
            <IconButton type="button" aria-label="User Role Permissions" aria-haspopup="dialog"
              aria-describedby="user-role-permissions-tooltip" onClick={() => setRolesOpen(true)}>
              <CircleHelp size={17} />
            </IconButton>
            <span id="user-role-permissions-tooltip" role="tooltip">User Role Permissions</span>
          </div>
        </>}
      />
      <div className="manage-users-body">{children}</div>
      {rolesOpen && <UserRolesDialog referenceOnly={Boolean(live)} onClose={() => setRolesOpen(false)} />}
    </section>
  );
}

export function ManageUsersCards({ activitiesSelected, selectView, users, activities, activityPeriod, children }: {
  activitiesSelected: boolean;
  selectView: (activities: boolean) => void;
  users?: number | undefined;
  activities?: number | undefined;
  activityPeriod: string;
  children: ReactNode;
}) {
  const tab = activitiesSelected ? "activities" : "users";
  return (
    <>
      <WorkspaceTabGroup id="manage-users-views" label="Manage Users views" className="manage-users-stats"
        value={tab} onChange={(next) => selectView(next === "activities")} options={[
          { id: "users", className: "manage-users-stat", label: <>
            <span className="manage-users-stat-label"><Users size={16} />Number of Users</span>
            <strong>{users ?? "—"}</strong>
          </> },
          { id: "activities", className: "manage-users-stat", label: <>
            <span className="manage-users-stat-label"><Activity size={16} />Activities Performed</span>
            <span className="manage-users-stat-bottom"><strong>{activities ?? "—"}</strong><span>{activityPeriod}</span></span>
          </> },
        ]} />
      <WorkspaceTabPanel groupId="manage-users-views" tab={tab}>{children}</WorkspaceTabPanel>
    </>
  );
}

export function ManageUsersSearch({ label, placeholder, value, onChange }: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(() => Boolean(value));
  const field = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    onChange("");
    trigger.current?.focus();
  }

  return (
    <div className="manage-users-search">
      <IconButton ref={trigger} type="button" aria-label={open ? "Close search" : label} aria-expanded={open}
        onClick={() => {
          if (open) close();
          else {
            setOpen(true);
            requestAnimationFrame(() => field.current?.focus());
          }
        }}>
        {open ? <X size={17} /> : <Search size={17} />}
      </IconButton>
      {open && <FormInput ref={field} aria-label={label} placeholder={placeholder} value={value} maxLength={100}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Escape") close(); }} />}
    </div>
  );
}

export function ManageUsersToolbar({ children, onAddCA, onAddUser, disabled }: {
  children: ReactNode;
  onAddCA?: (() => void) | undefined;
  onAddUser: () => void;
  disabled?: boolean | undefined;
}) {
  return (
    <WorkspaceFilterSection label="Manage users filters" className="manage-users-toolbar"
      actions={<ManageUsersActions onAddCA={onAddCA} onAddUser={onAddUser} disabled={disabled} />}>
      {children}
    </WorkspaceFilterSection>
  );
}

export function ManageUsersActions({ onAddCA, onAddUser, disabled }: {
  onAddCA?: (() => void) | undefined;
  onAddUser: () => void;
  disabled?: boolean | undefined;
}) {
  return (
    <div className="manage-users-actions">
      <Button type="button" variant="neutral" disabled={disabled || !onAddCA} onClick={onAddCA}>Add Your CA</Button>
      <Button type="button" variant="primary" disabled={disabled} onClick={onAddUser}>Add New User</Button>
    </div>
  );
}

export function ManageUsersTable({ caption, sort, onSort, children, afterTable }: {
  caption: string;
  sort: "ascending" | "descending" | "none";
  onSort: () => void;
  children: ReactNode;
  afterTable?: ReactNode;
}) {
  return (
    <WorkspaceTable
      className="manage-users-table-wrap"
      label="Business users table, scroll horizontally for more columns"
      tableClassName="manage-users-table"
      caption={caption}
      afterTable={afterTable}
      header={<tr>
        <th scope="col" aria-sort={sort}>
          <Button type="button" onClick={onSort}>User Name<ArrowDownUp size={14} /></Button>
        </th>
        <th scope="col">Mobile Number</th>
        <th scope="col">Role Type</th>
        <th scope="col">Status</th>
        <th scope="col"><span className="sr-only">Actions</span></th>
      </tr>}
    >{children}</WorkspaceTable>
  );
}
