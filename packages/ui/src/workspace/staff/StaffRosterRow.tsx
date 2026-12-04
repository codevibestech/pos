import { Clock3 } from "lucide-react";
import { STAFF_ATTENDANCE_OPTIONS, type StaffAttendanceCode } from "@pos/contracts";
import { Button } from "../../components/Button.tsx";
import { AttendanceActions } from "./AttendanceActions.tsx";
import { StaffBalance } from "./StaffBalance.tsx";
import type { StaffDayView, StaffRow } from "./staffAttendanceModel.ts";

export function StaffRosterRow({
  row,
  record,
  day,
  today,
  live,
  marksPending,
  balancePaise,
  paymentLabel,
  onSelect,
  onMark,
  onOvertime,
  onReset,
  onTime,
  onPayment,
}: {
  row: StaffRow;
  record: StaffDayView;
  day: string;
  today: string;
  live: boolean;
  marksPending: boolean;
  balancePaise: number | null;
  paymentLabel: "Clear Dues" | "Make Payment";
  onSelect: () => void;
  onMark: (code: StaffAttendanceCode) => void;
  onOvertime: () => void;
  onReset: () => void;
  onTime: () => void;
  onPayment: () => void;
}) {
  const canMark = day <= today && row.active && day >= row.added;
  return (
    <tr
      className="staff-clickable-row"
      tabIndex={0}
      onClick={(event) => {
        if (!(event.target as HTMLElement).closest("button,a,input,select"))
          onSelect();
      }}
      onKeyDown={(event) => {
        if (
          event.target === event.currentTarget &&
          ["Enter", " "].includes(event.key)
        ) {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <td>
        <Button
          type="button"
          className="staff-name"
          onClick={() => onSelect()}
        >
          {row.name}
        </Button>
        <small>
          {row.phone} · {row.staffType}
          {!row.active ? " · Inactive" : ""}
        </small>
      </td>
      <td>
        <span title="Payroll accrual is not connected">—</span>
      </td>
      <td><StaffBalance balancePaise={balancePaise} /></td>
      <td>
        <AttendanceActions
          code={record.status}
          subject={row.name}
          context="for"
          menuLabel={`More attendance options for ${row.name}`}
          editable={canMark}
          pending={marksPending}
          mark={(code) => onMark(code)}
          overtime={onOvertime}
          reset={onReset}
        />
        {record.status && !["P", "A"].includes(record.status) && (
          <small>
            {
              STAFF_ATTENDANCE_OPTIONS.find(
                (option) => option.code === record.status,
              )?.label
            }
          </small>
        )}
        {record.overtime > 0 && <small>Overtime: {record.overtime} min</small>}
        {live && record.defaultMark && <small title="From attendance settings">Default</small>}
        {!canMark && (
          <small>
            {row.active
              ? day < row.added
                ? "Before joining"
                : "Future date"
              : "Inactive"}
          </small>
        )}
      </td>
      <td>
        <Button
          type="button"
          className="staff-time"
          disabled={!canMark || marksPending}
          aria-label={`Edit times for ${row.name}`}
          title="Edit same-day check in and check out"
          onClick={onTime}
        >
          <Clock3 size={13} />
          {record.checkIn || "--:--"} — {record.checkOut || "--:--"}
        </Button>
      </td>
      <td>
        <span
          className="staff-muted"
          title="Staff app and location service are not connected"
        >
          Not available
        </span>
      </td>
      <td>
        <Button
          type="button"
          className="staff-link"
          onClick={onPayment}
        >
          {paymentLabel}
        </Button>
      </td>
    </tr>
  );
}
