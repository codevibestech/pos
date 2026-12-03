import { Link, useNavigate } from "react-router-dom";
import { useWorkspaceUI } from "../useWorkspaceUI.ts";
import { DescriptionSelect } from "../../components/DescriptionSelect.tsx";
import { type ReactNode, useState } from "react";
import { CalendarDays, ArrowDownUp } from "lucide-react";
import { formatINR } from "@pos/domain";
import { FormSelect } from "../../components/FormControls.tsx";

const TRANSACTION_FILTERS = [
  { id: "all", label: "All Transactions" },
  {
    id: "edited-old",
    label: "Edited Old Transaction",
    description: "Transactions edited 1 day after they were created",
  },
  { id: "edited", label: "Edited Any Transaction" },
  { id: "deleted", label: "Deleted Transaction" },
  { id: "created", label: "Created Transaction" },
] as const;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

export default function UserActivities({
  query,
  users,
  searchControl,
}: {
  searchControl: ReactNode;
  query: string;
  users: readonly { id: string; name: string; roleLabel: string }[];
}) {
  const navigate = useNavigate();
  const { activities } = useWorkspaceUI();
  const [userId, setUserId] = useState("all");
  const [kind, setKind] = useState("all");
  const [period, setPeriod] = useState("30");
  const [ascending, setAscending] = useState(false);
  const now = Date.now();
  const visible = activities
    .filter((activity) => {
      const user = users.find((item) => item.id === activity.userId);
      const date = new Date(activity.at);
      const inPeriod =
        period === "all" ||
        (date.getTime() <= now && date.getTime() >= now - Number(period) * 24 * 60 * 60 * 1000);
      return (
        inPeriod &&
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
      <div className="manage-users-activity-filters">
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
        <div className="manage-users-period">
          <CalendarDays size={16} aria-hidden="true" />
          <FormSelect
            aria-label="Filter activities by date"
            value={period}
            onChange={(event) => setPeriod(event.target.value)}
          >
            <option value="30">Last 30 Days</option>
            <option value="7">Last 7 Days</option>
            <option value="all">All Time</option>
          </FormSelect>
        </div>
      </div>
      <div
        className="manage-users-table-wrap"
        role="region"
        aria-label="User activities table, scroll horizontally for more columns"
        tabIndex={0}
      >
        <table className="manage-users-table manage-activity-table">
          <caption className="sr-only">Sample user activities</caption>
          <thead>
            <tr>
              <th scope="col" aria-sort={ascending ? "ascending" : "descending"}>
                <button type="button" onClick={() => setAscending((current) => !current)}>
                  Time of Activity
                  <ArrowDownUp size={14} />
                </button>
              </th>
              <th scope="col">Activity</th>
              <th scope="col">Transaction Details</th>
              <th scope="col">Performed By</th>
            </tr>
          </thead>
          <tbody>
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
                    {dateFormat.format(new Date(activity.at)).replaceAll("/", "-")} |{" "}
                    {timeFormat.format(new Date(activity.at))}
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
          </tbody>
        </table>
        {!visible.length && (
          <p className="manage-users-empty" role="status">
            No activities found. Try different filters.
          </p>
        )}
      </div>
    </>
  );
}
