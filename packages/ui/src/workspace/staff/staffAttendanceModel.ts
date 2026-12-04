import {
  defaultStaffSettings,
  staffPreviewDraftSchema,
  type CreateStaffInput,
  type StaffAttendanceCode,
  type StaffPaymentPreview,
  type StaffPreviewDraft,
  type StaffSettingsPreview,
  type StaffTimePreview,
} from "@pos/contracts";
import { formatScaledInteger, parseExactScaledDecimal, sumPaise } from "@pos/domain";
import type { createApiClient } from "@pos/api-client";

type StaffClient = ReturnType<typeof createApiClient>["staff"];
type StaffMember = Awaited<ReturnType<StaffClient["get"]>>;
export type SavedDay = Awaited<ReturnType<StaffClient["saveAttendance"]>>;
export type SavedMonth = Awaited<ReturnType<StaffClient["attendance"]>>;
export type SavedSettings = Awaited<ReturnType<StaffClient["settings"]>>;

export interface StaffAttendanceIntegration {
  scope: string;
  read: <T>(work: (staff: StaffClient) => Promise<T>) => Promise<T>;
  write: <T>(work: (staff: StaffClient) => Promise<T>) => Promise<T>;
}

export type StaffRow = StaffPreviewDraft & {
  id: string;
  active: boolean;
  added: string;
  member?: StaffMember;
};
export type StaffDayView = StaffTimePreview & {
  status?: StaffAttendanceCode | undefined;
  overtime: number;
  defaultMark?: boolean;
};
export type Payment = StaffPaymentPreview & { staffId: string; id: string };

export const blankAttendance: StaffDayView = { checkIn: "", checkOut: "", overtime: 0 };
const reminderDefaults = {
  reminder: false,
  reminderTime: "10:00",
};
export const defaultSettings = settingsDraft({ version: 0, settings: defaultStaffSettings });

const indiaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" });
export const staffToday = () => indiaDate.format(new Date());
export function previousDay(day: string) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}
export const displayDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
  });

export function staffMonthDays(month: string) {
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const length = new Date(year, monthNumber, 0).getDate();
  return Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

export const parseStaffPaise = (text: string) => parseExactScaledDecimal(text, 2) ?? 0;

export function previewBalance(staff: StaffRow, payments: readonly Payment[], date: string) {
  return sumPaise([
    staff.added <= date ? parseStaffPaise(staff.opening) * (staff.direction === "To Pay" ? 1 : -1) : 0,
    ...payments
      .filter((payment) => payment.staffId === staff.id && payment.date <= date)
      .map((payment) => parseStaffPaise(payment.amount) * (payment.paymentType === "Collection" ? 1 : -1)),
  ]);
}

export function staffRow(member: StaffMember): StaffRow {
  const { pay } = member;
  const opening = pay?.openingBalancePaise ?? 0;
  const localMobile = member.phone.replace(/^\+91/, "");
  const useLocalMobile = member.source === "manual" && staffPreviewDraftSchema.shape.phone.safeParse(localMobile).success;
  return {
    id: member.id,
    name: member.name,
    phone: useLocalMobile ? localMobile : member.phone,
    staffType: member.staffType,
    active: member.status === "active",
    added: member.enrolledOn,
    salary: pay ? formatScaledInteger(pay.salaryPaise, 2) : "",
    payout: pay?.payout ?? "Monthly",
    cycle: pay?.cycleDay ?? 1,
    opening: formatScaledInteger(Math.abs(opening), 2),
    direction: opening < 0 ? "To Receive" : "To Pay",
    member,
  };
}

export function staffPay(draft: StaffPreviewDraft): CreateStaffInput["pay"] {
  return {
    payout: draft.payout,
    salaryPaise: parseStaffPaise(draft.salary),
    cycleDay: draft.cycle,
    openingBalancePaise: parseStaffPaise(draft.opening) * (draft.direction === "To Pay" ? 1 : -1),
  };
}

export function settingsDraft(saved: SavedSettings): StaffSettingsPreview {
  const { shiftMinutes, weeklyOff, presentDefault } = saved.settings;
  return {
    ...reminderDefaults,
    presentDefault,
    hours: Math.floor(shiftMinutes / 60),
    minutes: shiftMinutes % 60,
    weeklyOff,
  };
}

export function savedAttendance(day: SavedDay): StaffDayView {
  return {
    ...(day.code ? { status: day.code } : {}),
    checkIn: day.checkIn ?? "",
    checkOut: day.checkOut ?? "",
    overtime: day.overtimeMinutes,
  };
}

export function displayAttendance(
  row: StaffRow,
  date: string,
  today: string,
  settings: StaffSettingsPreview,
  entry: Partial<StaffDayView> | undefined,
): StaffDayView {
  const eligible = row.active && date >= row.added && date <= today;
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  let status: StaffAttendanceCode | undefined;
  if (eligible) {
    if (settings.weeklyOff.includes(weekday)) status = "WO";
    else if (settings.presentDefault) status = "P";
  }
  return { ...blankAttendance, status, ...entry, defaultMark: Boolean(status && !entry?.status) };
}
