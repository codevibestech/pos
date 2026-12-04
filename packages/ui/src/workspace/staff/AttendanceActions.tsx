import { STAFF_ATTENDANCE_OPTIONS, type StaffAttendanceCode } from "@pos/contracts";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { Button } from "../../components/Button.tsx";

const primaryMarks = STAFF_ATTENDANCE_OPTIONS.filter(({ code }) => code === "P" || code === "A");
const moreMarks = STAFF_ATTENDANCE_OPTIONS.filter(({ code }) => code !== "P" && code !== "A");

export function AttendanceActions({
  code, subject, context, menuLabel, editable, pending, mark, overtime, reset,
}: {
  code: StaffAttendanceCode | undefined;
  subject: string;
  context: "for" | "on";
  menuLabel: string;
  editable: boolean;
  pending: boolean;
  mark: (code: StaffAttendanceCode) => void;
  overtime: () => void;
  reset?: () => void;
}) {
  return (
    <div className="staff-attendance-actions">
      {primaryMarks.map((option) => (
        <Button
          type="button"
          key={option.code}
          title={`${option.label} · ${subject}`}
          aria-label={`${option.label} ${context} ${subject}`}
          aria-pressed={code === option.code}
          disabled={!editable || pending}
          className={code === option.code ? `staff-status-${option.code} selected` : ""}
          onClick={() => mark(option.code)}
        >
          {option.code}
        </Button>
      ))}
      {editable && (
        <ActionMenu
          label={menuLabel}
          {...(context === "for" ? { trigger: <span>···</span> } : {})}
          pending={pending}
          actions={[
            ...moreMarks.map((option) => ({
              label: option.label,
              onClick: () => mark(option.code),
            })),
            { label: "Add Overtime", onClick: overtime },
            ...(reset ? [{ label: "Reset to default", onClick: reset }] : []),
          ]}
        />
      )}
    </div>
  );
}
