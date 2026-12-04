import { WorkspaceFilterSection } from "../../components/WorkspaceFilters.tsx";
import { Link, useNavigate } from "react-router-dom";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import { DescriptionSelect } from "../../components/DescriptionSelect.tsx";
import { type ReactNode, useState } from "react";
import { formatINR } from "@pos/domain";
import type { UserActivityFilters } from "@pos/contracts";
import { FormSelect } from "../../components/FormControls.tsx";
import { manageUsersTimestamp } from "./ManageUsersResults.tsx";
import { ActivityPeriodPicker, TRANSACTION_FILTERS, UserActivityTable } from "./UserActivityLayout.tsx";
import { activityInRange, type ActivityDateRange } from "./activityDates.ts";

export default function UserActivities({
  query,
  users,
  searchControl,
  dateRange,
  dateBounds,
  onDateRangeChange,
}: {
  searchControl: ReactNode;
  query: string;
  users: readonly { id: string; name: string; roleLabel: string }[];
  dateRange: ActivityDateRange;
  dateBounds: UserActivityFilters;
  onDateRangeChange: (range: ActivityDateRange) => void;
}) {
  const navigate = useNavigate();
  const { activities } = useWorkspaceUI();
  const [userId, setUserId] = useState("all");
  const [kind, setKind] = useState("all");
  const [ascending, setAscending] = useState(false);
  const visible = activities
    .filter((activity) => {
      const user = users.find((item) => item.id === activity.userId);
      return (
        activityInRange(activity.at, dateBounds) &&
        (userId === "all" || activity.userId === userId) &&
        (kind === "all" || kind === "created") &&
        `${activity.label} ${activity.party} ${activity.reference} ${user?.name ?? ""} ${user?.roleLabel ?? ""}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())
      );
    })
    .sort((first, second) => (Date.parse(first.at) - Date.parse(second.at)) * (ascending ? 1 : -1));

  return (
    <>
      <WorkspaceFilterSection label="User activity filters" className="manage-users-activity-filters">
        {searchControl}
        <FormSelect
          aria-label="Filter activities by user"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
        >
          <option value="all">All Users</option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.name}
            </option>
          ))}
        </FormSelect>
        <DescriptionSelect
          label="Filter activities by transaction"
          value={kind}
          onChange={setKind}
          options={TRANSACTION_FILTERS}
        />
        <ActivityPeriodPicker range={dateRange} onChange={onDateRangeChange} />
      </WorkspaceFilterSection>
      <UserActivityTable ascending={ascending} onSort={() => setAscending((current) => !current)}
        afterTable={!visible.length && <p className="manage-users-empty" role="status">No activities found. Try different filters.</p>}>
          {visible.map((activity) => {
            const user = users.find((item) => item.id === activity.userId);
            return (
              <tr
                key={activity.id}
                className="manage-activity-row"
                tabIndex={0}
                aria-label={`Open voucher ${activity.reference} for ${activity.party}`}
                onClick={(event) => {
                  if (!(event.target instanceof Element && event.target.closest("a, button")))
                    navigate(`/app/reports/audit-voucher/${activity.id}`);
                }}
                onKeyDown={(event) => {
                  if (
                    event.target === event.currentTarget &&
                    (event.key === "Enter" || event.key === " ")
                  ) {
                    event.preventDefault();
                    navigate(`/app/reports/audit-voucher/${activity.id}`);
                  }
                }}
              >
                <td className="manage-activity-time">
                  {manageUsersTimestamp(activity.at)}
                </td>
                <td>
                  <span className="manage-activity-badge">{activity.label}</span>
                </td>
                <td>
                  <div className="manage-activity-transaction">
                    <Link
                      to={`/app/reports/audit-voucher/${activity.id}`}
                      aria-label={`Open voucher ${activity.reference} for ${activity.party}`}
                    >
                      {activity.party}
                    </Link>
                    <span>{formatINR(activity.amountPaise)}</span>
                  </div>
                  <small>{activity.reference}</small>
                </td>
                <td>
                  {user?.name ?? "Unknown user"}
                  <small>{user?.roleLabel ?? ""}</small>
                </td>
              </tr>
            );
          })}
      </UserActivityTable>
    </>
  );
}
