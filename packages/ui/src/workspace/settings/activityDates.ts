import type { UserActivityFilters } from "@pos/contracts";
import { workspaceDatePresets, workspaceDateRange } from "../dateRange.ts";

export type ActivityDateRange = { period: string; from: string; to: string };
export const defaultActivityDateRange: ActivityDateRange = { period: "Last 30 Days", from: "", to: "" };

export function activityPeriodLabel(period: string) {
  if (period === "Custom") return "Custom Date Range";
  if (period === "All Dates") return "All Time";
  return period;
}

export const activityDateOptions = workspaceDatePresets
  .filter((period) => period !== "Previous Fiscal Year")
  .map((period) => ({ value: period, label: activityPeriodLabel(period) }));

const indiaDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" });

export function activityToday(now = new Date()) {
  return indiaDate.format(now);
}

export function activityDateBounds(range: ActivityDateRange, today = activityToday()): UserActivityFilters {
  if (range.period === "All Dates") return {};
  const { from, to } = workspaceDateRange(range.period, today, range.from, range.to);
  const end = new Date(`${to}T00:00:00+05:30`);
  end.setUTCDate(end.getUTCDate() + 1);
  return { from: new Date(`${from}T00:00:00+05:30`).toISOString(), to: end.toISOString() };
}

export function activityInRange(at: string, { from, to }: UserActivityFilters) {
  const timestamp = Date.parse(at);
  return (!from || timestamp >= Date.parse(from)) && (!to || timestamp < Date.parse(to));
}
