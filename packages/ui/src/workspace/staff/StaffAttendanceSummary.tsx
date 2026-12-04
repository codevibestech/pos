import { STAFF_ATTENDANCE_OPTIONS, type StaffAttendanceCode } from "@pos/contracts";

export function StaffAttendanceSummary({ count }: {
  count: (code: StaffAttendanceCode) => number | "—";
}) {
  return (
    <div className="staff-summary">
      {STAFF_ATTENDANCE_OPTIONS.map(({ label, code }) => (
        <div key={code} className={`staff-stat staff-status-${code}`}>
          <span>{label} ({code})</span>
          <strong>{count(code)}</strong>
        </div>
      ))}
    </div>
  );
}
