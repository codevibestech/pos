import {
  STAFF_OFFLINE_ENROLLMENT_DAYS,
  type StaffAttendanceWrite,
  type StaffMemberRecord,
  type StaffOvertimeSnapshot,
} from "@pos/contracts";
import { calculateStaffOvertime } from "@pos/domain";

/**
 * Pure Staff write rules shared by the API service and the offline planner, so a
 * day saved offline is accepted or refused on upload for the same reasons.
 * Each returns a problem for the caller to raise in its own error type.
 */
export type StaffRuleProblem = { kind: "invalid" | "conflict"; message: string };
type Staff = Pick<StaffMemberRecord, "pay" | "enrolledOn" | "inactiveOn">;
type AttendanceRequest = Pick<StaffAttendanceWrite, "overtime" | "overtimeMinutes" | "code">;
type SavedOvertime = { overtime: StaffOvertimeSnapshot | null; overtimeMinutes: number };

const shiftDays = (date: string, days: number) => {
  const value = new Date(date + "T00:00:00Z");
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};

/** An offline-created staff member may keep the India date it was added, within the offline window. */
export function staffEnrollmentProblem(enrolledOn: string, today: string): StaffRuleProblem | null {
  if (enrolledOn > today)
    return { kind: "invalid", message: "Staff enrollment cannot be in the future." };
  if (enrolledOn < shiftDays(today, -STAFF_OFFLINE_ENROLLMENT_DAYS))
    return {
      kind: "invalid",
      message: `Staff added offline must be uploaded within ${STAFF_OFFLINE_ENROLLMENT_DAYS} days.`,
    };
  return null;
}

/** Attendance can be saved for active staff from enrollment through today. */
export function staffAttendanceDateProblem(
  staff: Pick<Staff, "enrolledOn" | "inactiveOn">,
  date: string,
  today: string,
): StaffRuleProblem | null {
  if (staff.inactiveOn)
    return { kind: "conflict", message: "Reactivate staff before editing attendance" };
  if (date < staff.enrolledOn || date > today)
    return { kind: "invalid", message: "Choose a date from enrollment through today" };
  return null;
}

/** Saved overtime for a day write. shiftMinutes is the business setting at save time. */
export function resolveStaffOvertime(
  staff: Pick<Staff, "pay">,
  current: SavedOvertime | undefined,
  request: AttendanceRequest,
  shiftMinutes: number,
): { overtime: StaffOvertimeSnapshot | null } | { problem: StaffRuleProblem } {
  const { overtime, overtimeMinutes: minutes, code } = request;
  if (overtime === null) return { overtime: null };
  if (overtime === undefined) {
    if (!current?.overtime) return { overtime: null };
    if (minutes !== current.overtimeMinutes || (code !== "P" && code !== "HD"))
      return {
        problem: {
          kind: "conflict",
          message:
            "Update or explicitly remove the saved overtime before changing its duration or attendance status",
        },
      };
    return { overtime: current.overtime };
  }
  if (overtime.type === "fixed")
    return { overtime: { ...overtime, ...calculateStaffOvertime(overtime) } };
  if (overtime.type === "hourly_custom")
    return { overtime: { ...overtime, ...calculateStaffOvertime({ ...overtime, minutes }) } };
  if (!staff.pay)
    return {
      problem: {
        kind: "conflict",
        message: "Set up staff salary before using an overtime multiplier",
      },
    };
  const { salaryPaise, payout } = staff.pay;
  const terms = { ...overtime, salaryPaise, payout, shiftMinutes };
  return { overtime: { ...terms, ...calculateStaffOvertime({ ...terms, minutes }) } };
}

/** Rules every client and the API apply to a staff profile change. */
export function staffUpdateProblem(
  current: Pick<Staff, "pay"> & { phone: string; linked: boolean },
  changes: { pay?: unknown; phone?: string | undefined },
): StaffRuleProblem | null {
  if (changes.pay && current.pay !== null)
    return {
      kind: "conflict",
      message: "Payroll terms are already configured for this staff member",
    };
  if (current.linked && changes.phone && changes.phone !== current.phone)
    return { kind: "conflict", message: "The mobile number is linked to Manage Users" };
  return null;
}
