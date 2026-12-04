import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { Link } from "react-router-dom";
import { Plus, Users } from "lucide-react";
import { STAFF_PREVIEW_TYPES, type StaffAttendanceCode, type StaffPreviewDraft } from "@pos/contracts";
import { sumPaise } from "@pos/domain";
import { AsyncError, LoadingSpinner } from "../../components/AsyncState.tsx";
import { Button } from "../../components/Button.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { LoadMoreButton } from "../../components/Pagination.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { WorkspaceFilterSection, WorkspaceFilterSelect } from "../../components/WorkspaceFilters.tsx";
import { StaffAttendanceSummary } from "./StaffAttendanceSummary.tsx";
import { StaffBalance } from "./StaffBalance.tsx";
import { StaffRosterHeader } from "./StaffRosterHeader.tsx";
import { StaffRosterRow } from "./StaffRosterRow.tsx";
import { displayDay, previousDay, type StaffDayView, type StaffRow } from "./staffAttendanceModel.ts";

export type StaffFilter = "All" | "Deactivated Staff" | StaffPreviewDraft["staffType"];

const attendanceDates = [
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "custom", label: "Choose date" },
];
const staffTypes = [
  { value: "All", label: "All staff types" },
  ...STAFF_PREVIEW_TYPES.map((type) => ({ value: type, label: type })),
  { value: "Deactivated Staff", label: "Deactivated Staff" },
];

type RosterStatus = {
  loading: boolean;
  error: string | undefined;
  retry: () => void;
  settingsError: boolean;
  retrySettings: () => void;
  emptyReady: boolean;
  directoryError: boolean;
  retryDirectory: () => void;
  loadMore?: () => void;
  loadingMore?: boolean;
};

export function StaffRoster({
  integration, today, day, setDay, period, setPeriod, filter, setFilter, notice,
  visible, hasStaff, status, serverTotals, settingsReady, marksPending, readAttendance,
  markAttendance, resetAttendance, balance, openSettings, addStaff,
  selectStaff, openTime, openOvertime, openPayment,
}: {
  integration: boolean;
  today: string;
  day: string;
  setDay: (day: string) => void;
  period: string;
  setPeriod: (period: string) => void;
  filter: StaffFilter;
  setFilter: (filter: StaffFilter) => void;
  notice: string;
  visible: StaffRow[];
  hasStaff: boolean;
  status: RosterStatus;
  serverTotals: Record<StaffAttendanceCode, number> | undefined;
  settingsReady: boolean;
  marksPending: boolean;
  readAttendance: (row: StaffRow) => StaffDayView;
  markAttendance: (row: StaffRow, date: string, patch: Partial<StaffDayView>) => void;
  resetAttendance: (row: StaffRow) => void;
  balance: (row: StaffRow, date: string) => number | null;
  openSettings: () => void;
  addStaff: () => void;
  selectStaff: (id: string) => void;
  openTime: (row: StaffRow) => void;
  openOvertime: (row: StaffRow) => void;
  openPayment: (row: StaffRow) => void;
}) {
  return (
    <>
      <StaffRosterHeader
        preview={!integration}
        settingsReady={settingsReady}
        onSettings={openSettings}
      />
      <div className="staff-body">
        <p className="staff-preview-info">
          {integration
            ? "Attendance totals count saved marks. Payroll and payment posting are unavailable."
            : "Preview only. Changes reset when you leave this page; no payroll or expense entries are saved."}
        </p>
        {status.settingsError && (
          <AsyncError title="Could not load attendance settings." onRetry={status.retrySettings} />
        )}
        <StaffAttendanceSummary count={(code) => integration
          ? serverTotals?.[code] ?? "—"
          : visible.filter((row) => readAttendance(row).status === code).length} />
        <WorkspaceFilterSection label="Staff attendance filters" className="staff-toolbar">
          <span>
            {day === today ? "Today · " : ""}
            {displayDay(day)}
          </span>
          <WorkspaceFilterSelect
            label="Attendance date range"
            labelClassName="staff-toolbar-select"
            value={period}
            options={attendanceDates}
            onChange={(next) => {
              setPeriod(next);
              if (next === "today") setDay(today);
              if (next === "yesterday") setDay(previousDay(today));
            }}
          />
          {period === "custom" && (
            <label>
              <span className="sr-only">Attendance date</span>
              <FormInput
                type="date"
                aria-label="Attendance date"
                required
                max={today}
                value={day}
                onChange={(event) => {
                  if (event.target.value) setDay(event.target.value);
                }}
              />
            </label>
          )}
          <WorkspaceFilterSelect
            label="Staff type"
            value={filter}
            options={staffTypes}
            onChange={(next) => setFilter(next as StaffFilter)}
          />
          <div className="staff-toolbar-actions">
            <Button type="button" className="staff-primary" disabled={Boolean(status.error)} onClick={addStaff}>
              <Plus size={15} />
              Add Staff
            </Button>
          </div>
        </WorkspaceFilterSection>
        <p className="staff-live-message" role="status">
          {notice}
        </p>
        <TableRegion
          className="staff-table-region"
          role="region"
          aria-label="Staff attendance table"
          tabIndex={0}
        >
          <WorkspaceTable
            embedded
            tableClassName="staff-table"
            header={<tr>
              <th>Staff Name</th>
              <th title="Requires payroll accrual integration">Last Month Due</th>
              <th>
                Balance <small>as of selected date</small>
              </th>
              <th>Attendance</th>
              <th>Check In — Check Out</th>
              <th>Geo-Location</th>
              <th>
                <span className="sr-only">Actions</span>
              </th>
            </tr>}
            footer={visible.length > 0 && <>
              <tr>
                <th>Total ({visible.length})</th>
                <td>—</td>
                <td>
                  <StaffBalance balancePaise={
                    integration ? null : sumPaise(visible.map((row) => balance(row, day) ?? 0))
                  } />
                </td>
                <td colSpan={4} />
              </tr>
            </>}
          >
            {visible.map((row) => (
              <StaffRosterRow
                key={row.id}
                row={row}
                record={readAttendance(row)}
                day={day}
                today={today}
                live={integration}
                marksPending={marksPending}
                balancePaise={balance(row, day)}
                paymentLabel={integration || (balance(row, today) ?? 0) > 0 ? "Clear Dues" : "Make Payment"}
                onSelect={() => selectStaff(row.id)}
                onMark={(code) => markAttendance(row, day, { status: code })}
                onOvertime={() => openOvertime(row)}
                onReset={() => resetAttendance(row)}
                onTime={() => openTime(row)}
                onPayment={() => openPayment(row)}
              />
            ))}
          </WorkspaceTable>
          {integration && status.loading && <LoadingSpinner label="Loading staff attendance" compact />}
          {integration && status.error && (
            <AsyncError title={status.error} onRetry={status.retry} />
          )}
          {integration && !status.error && status.directoryError && visible.length === 0 && (
            <AsyncError title="Could not check the staff directory." onRetry={status.retryDirectory} />
          )}
          {integration && status.loadMore && (
            <LoadMoreButton disabled={status.loadingMore ?? false} onClick={status.loadMore} />
          )}
          {visible.length === 0 && (!integration || (status.emptyReady)) && (
            <div className="staff-empty">
              <div className="staff-empty-icon">
                <Users size={29} />
              </div>
              <h2>
                {hasStaff ? "No staff match this filter" : "Start with your first staff member"}
              </h2>
              <p>
                {hasStaff
                  ? "Choose another date or staff type to see your team."
                  : "Add a staff member and their salary details, then mark daily attendance and keep track of payments."}
              </p>
              {hasStaff ? (
                <Button type="button" onClick={() => setFilter("All")}>
                  Show all staff
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    className="staff-primary"
                    onClick={addStaff}
                  >
                    <Plus size={15} />
                    Add your first staff member
                  </Button>
                  <Link to="/app/manage-users">
                    Need to manage business access? Go to Manage Users
                  </Link>
                </>
              )}
            </div>
          )}
        </TableRegion>
        <p className="staff-balance-note">
          {integration
            ? "Payroll balances and last-month dues are unavailable."
            : "Balances include opening balances less preview payments. Salary accrual and last-month dues are not calculated."}
        </p>
      </div>
    </>
  );
}
