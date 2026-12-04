import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import type { ComponentProps } from "react";
import type { StaffAttendanceCode } from "@pos/contracts";
import { Pencil } from "lucide-react";
import { AsyncError, LoadingSpinner } from "../../components/AsyncState.tsx";
import { Button } from "../../components/Button.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { AttendanceActions } from "./AttendanceActions.tsx";
import { StaffAttendanceSummary } from "./StaffAttendanceSummary.tsx";
import { StaffMonthPicker } from "./StaffMonthPicker.tsx";
import { displayDay, type StaffDayView } from "./staffAttendanceModel.ts";

export function StaffMonthlyAttendance({
  days, monthPicker, count, readDay, canEditDay, ready, marksPending,
  status, onMark, onTime, onOvertime,
}: {
  days: readonly string[];
  monthPicker: ComponentProps<typeof StaffMonthPicker>;
  count: (code: StaffAttendanceCode) => number | "—";
  readDay: (date: string) => StaffDayView;
  canEditDay: (date: string) => boolean;
  ready: boolean;
  marksPending: boolean;
  status: { pending: boolean; error: boolean; retry: () => void } | undefined;
  onMark: (date: string, code: StaffAttendanceCode) => void;
  onTime: (date: string) => void;
  onOvertime: (date: string) => void;
}) {
  return (
    <>
      <StaffMonthPicker {...monthPicker} />
      <StaffAttendanceSummary count={count} />
      <TableRegion
        className="staff-table-region"
        role="region"
        aria-label="Monthly staff attendance"
        tabIndex={0}
      >
        <WorkspaceTable
          embedded
          tableClassName="staff-table"
          header={<tr>
            <th>Date</th>
            <th>Attendance</th>
            <th>Check In</th>
            <th>Check Out</th>
          </tr>}
        >
          {status?.pending && <tr><td colSpan={4}><LoadingSpinner label="Loading monthly attendance" compact /></td></tr>}
          {status?.error && <tr><td colSpan={4}><AsyncError title="Could not load monthly attendance." onRetry={status.retry} /></td></tr>}
          {!status?.pending && !status?.error && days.map((date) => {
            const value = readDay(date);
            const enabled = canEditDay(date);
            const canUpdate = enabled && !marksPending && ready;
            return (
              <tr key={date}>
                <td>{displayDay(date)}</td>
                <td>
                  <AttendanceActions
                    code={value.status}
                    subject={date}
                    context="on"
                    menuLabel={`Attendance options on ${date}`}
                    editable={enabled}
                    pending={!canUpdate}
                    mark={(code) => onMark(date, code)}
                    overtime={() => onOvertime(date)}
                  />
                  {value.status && !["P", "A"].includes(value.status) && <span>{value.status}</span>}
                  {value.overtime > 0 && <small>{value.overtime} min overtime</small>}
                  {status && value.defaultMark && <small title="From attendance settings">Default</small>}
                </td>
                <td>
                  <Button
                    type="button"
                    className="staff-time"
                    disabled={!canUpdate}
                    aria-label={`Check in on ${date}`}
                    onClick={() => onTime(date)}
                  >
                    {value.checkIn || "—"}
                    <Pencil size={12} />
                  </Button>
                </td>
                <td>
                  <Button
                    type="button"
                    className="staff-time"
                    disabled={!canUpdate}
                    aria-label={`Check out on ${date}`}
                    onClick={() => onTime(date)}
                  >
                    {value.checkOut || "—"}
                    <Pencil size={12} />
                  </Button>
                </td>
              </tr>
            );
          })}
        </WorkspaceTable>
      </TableRegion>
    </>
  );
}
