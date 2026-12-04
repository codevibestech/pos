import { useState } from "react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { USER_ACTIVITY_ACTIONS, userActivityActionSchema, type UserActivity, type UserActivityFilters } from "@pos/contracts";
import { DescriptionSelect } from "../../components/DescriptionSelect.tsx";
import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { FormSelect } from "../../components/FormControls.tsx";
import { LoadMoreButton } from "../../components/Pagination.tsx";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { manageUsersKey, useManageUsersQuery, userRoleLabel, type ManageUsersIntegration } from "./manageUsersData.ts";
import { ManageUsersSearch } from "./ManageUsersLayout.tsx";
import { ManageUsersPagination, ManageUsersReadState, manageUsersTimestamp } from "./ManageUsersResults.tsx";
import { ActivityPeriodPicker, TRANSACTION_FILTERS, UserActivityTable } from "./UserActivityLayout.tsx";
import type { ActivityDateRange } from "./activityDates.ts";

const actionLabels: Record<UserActivity["action"], string> = {
  "invitation.created": "Invitation created",
  "invitation.resent": "Invitation link renewed",
  "invitation.cancelled": "Invitation cancelled",
  "invitation.accepted": "Invitation accepted",
  "member.updated": "User updated",
  "member.revoked": "Access revoked",
};

const activityOptions = [
  { id: "all", label: "All Management Activity" },
  ...USER_ACTIVITY_ACTIONS.map((id) => ({ id, label: actionLabels[id] })),
  ...TRANSACTION_FILTERS.map(({ id, label }) => ({
    id: `transaction-${id}`, label, description: "Transaction activity is unavailable.",
  })),
];

export function LiveUserActivities({ integration, currentUserId, dateRange, dateBounds, onDateRangeChange }: {
  integration: ManageUsersIntegration;
  currentUserId: string;
  dateRange: ActivityDateRange;
  dateBounds: UserActivityFilters;
  onDateRangeChange: (range: ActivityDateRange) => void;
}) {
  const [query, setQuery] = useState("");
  const [actor, setActor] = useState("");
  const [kind, setKind] = useState("all");
  const [page, setPage] = useState(1);
  const [ascending, setAscending] = useState(false);
  const action = userActivityActionSchema.safeParse(kind);
  const isManagementActivity = kind === "all" || action.success;
  const activities = useManageUsersQuery(integration, ["activities", actor, kind, dateBounds, page], (client) => client.activities({
    ...dateBounds,
    actorUserId: actor || undefined,
    action: action.data,
    page,
  }), { enabled: isManagementActivity });
  const actors = useInfiniteQuery({
    ...workspaceReadPolicy,
    queryKey: [...manageUsersKey(integration.scope), "actors"],
    queryFn: ({ pageParam }) => integration.read((client) => client.list({ status: "all", page: pageParam, pageSize: 100 })),
    initialPageParam: 1,
    getNextPageParam: (data) => data.page * data.pageSize < data.totalCount ? data.page + 1 : undefined,
  });
  const actorOptions = new Map<string, string>([[currentUserId, "You"]]);
  for (const result of actors.data?.pages ?? []) {
    for (const member of result.members) {
      if (!actorOptions.has(member.userId)) actorOptions.set(member.userId, member.displayName ?? member.phone);
    }
  }
  for (const entry of activities.data?.activities ?? []) {
    if (!actorOptions.has(entry.actorUserId)) actorOptions.set(entry.actorUserId, entry.actorName ?? entry.actorUserId);
  }
  if (actor && !actorOptions.has(actor)) actorOptions.set(actor, actor);
  const search = query.trim().toLowerCase();
  const filtered = (activities.data?.activities ?? []).filter((entry) => [
    actionLabels[entry.action], entry.actorName, entry.targetName, entry.actorRole && userRoleLabel(entry.actorRole),
  ].some((value) => value?.toLowerCase().includes(search)));
  const rows = ascending ? [...filtered].reverse() : filtered;

  return (
    <>
      <WorkspaceFilterSection label="User activity filters" className="manage-users-activity-filters">
        <ManageUsersSearch label="Search activities" placeholder="Search this page" value={query} onChange={setQuery} />
        <FormSelect aria-label="Filter activities by user" value={actor} onChange={(event) => { setActor(event.target.value); setPage(1); }}>
          <option value="">All Users</option>
          {[...actorOptions].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </FormSelect>
        {actors.hasNextPage && (
          <LoadMoreButton className="manage-users-page-button" disabled={actors.isFetchingNextPage}
            onClick={() => { void actors.fetchNextPage(); }}>Load more users</LoadMoreButton>
        )}
        <DescriptionSelect label="Filter activities by type" value={kind} options={activityOptions}
          onChange={(value) => { setKind(value); setPage(1); }} />
        <ActivityPeriodPicker range={dateRange} onChange={(value) => { onDateRangeChange(value); setPage(1); }} />
      </WorkspaceFilterSection>
      {actors.isError && <ManageUsersReadState query={actors} label="activity users" />}
      {!isManagementActivity ? (
        <p className="manage-users-empty" role="status">Transaction activity is unavailable. Select a management activity to see user and invitation changes.</p>
      ) : <>
        <ManageUsersReadState query={activities} label="activities" />
        {activities.data && <UserActivityTable live ascending={ascending} onSort={() => setAscending((value) => !value)}
          afterTable={!rows.length && <p className="manage-users-empty" role="status">No activities found. Try different filters.</p>}>
          {rows.map((entry) => (
            <tr key={entry.id}>
              <td className="manage-activity-time">{manageUsersTimestamp(entry.createdAt)}</td>
              <td><span className="manage-activity-badge">{actionLabels[entry.action]}</span></td>
              <td>
                {entry.targetName ?? (entry.targetType === "member" ? "Business member" : "Invitation")}
                {entry.role && <small>{entry.previousRole && entry.previousRole !== entry.role
                  ? `${userRoleLabel(entry.previousRole)} → ${userRoleLabel(entry.role)}`
                  : userRoleLabel(entry.role)}</small>}
              </td>
              <td>{entry.actorName ?? "Unknown user"}{entry.actorRole && <small>{userRoleLabel(entry.actorRole)}</small>}</td>
            </tr>
          ))}
        </UserActivityTable>}
        <ManageUsersPagination label="Activity pages" data={activities.data} page={page} onChange={setPage} pending={activities.isFetching} />
      </>}
    </>
  );
}
