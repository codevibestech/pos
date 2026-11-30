export const dateText = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const workspaceDatePresets = [
  "Today",
  "Yesterday",
  "This Week",
  "Last Week",
  "Last 7 Days",
  "This Month",
  "Previous Month",
  "Last 30 Days",
  "This Quarter",
  "Previous Quarter",
  "Current Fiscal Year",
  "Previous Fiscal Year",
  "Last 365 Days",
  "Custom",
  "All Dates",
];
export function workspaceDateRange(period: string, today: string, from: string, to: string) {
  const end = new Date(`${today}T12:00:00`);
  const start = new Date(end);
  const shift = (days: number) => {
    start.setDate(start.getDate() - days);
  };
  switch (period) {
    case "Today":
      break;
    case "Yesterday":
      shift(1);
      end.setDate(end.getDate() - 1);
      break;
    case "This Week":
      shift((start.getDay() + 6) % 7);
      break;
    case "Last Week":
      shift(((start.getDay() + 6) % 7) + 7);
      end.setTime(start.getTime());
      end.setDate(end.getDate() + 6);
      break;
    case "Last 7 Days":
      shift(6);
      break;
    case "This Month":
      start.setDate(1);
      break;
    case "Previous Month":
      start.setDate(1);
      start.setMonth(start.getMonth() - 1);
      end.setDate(0);
      break;
    case "Last 30 Days":
      shift(29);
      break;
    case "This Quarter":
      start.setMonth(Math.floor(start.getMonth() / 3) * 3, 1);
      break;
    case "Previous Quarter":
      start.setMonth(Math.floor(start.getMonth() / 3) * 3 - 3, 1);
      end.setTime(start.getTime());
      end.setMonth(end.getMonth() + 3, 0);
      break;
    case "Current Fiscal Year":
      start.setFullYear(start.getMonth() < 3 ? start.getFullYear() - 1 : start.getFullYear(), 3, 1);
      break;
    case "Previous Fiscal Year":
      start.setFullYear(
        start.getMonth() < 3 ? start.getFullYear() - 2 : start.getFullYear() - 1,
        3,
        1,
      );
      end.setFullYear(start.getFullYear() + 1, 2, 31);
      break;
    case "Last 365 Days":
      shift(364);
      break;
    case "All Dates":
      return { from: "", to: "9999-12-31" };
    case "Custom":
      return { from, to };
  }
  return { from: dateText(start), to: dateText(end) };
}
