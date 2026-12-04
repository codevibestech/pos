import { z } from "zod";
import { calendarDaySchema } from "./payment-preview.ts";
import { phoneSchema } from "./primitives.ts";

// UI exploration only. These drafts are not payroll or membership API commands.
export const STAFF_PREVIEW_TYPES = ["Staff", "Salesman", "Stock Manager", "Delivery Boy"] as const;
export const STAFF_ATTENDANCE_OPTIONS = [
  { code: "P", label: "Present" },
  { code: "A", label: "Absent" },
  { code: "HD", label: "Half Day" },
  { code: "PL", label: "Paid Leave" },
  { code: "WO", label: "Weekly Off" },
] as const;
export type StaffAttendanceCode = (typeof STAFF_ATTENDANCE_OPTIONS)[number]["code"];
const amountText = z
  .string()
  .trim()
  .regex(/^\d{1,9}(?:\.\d{1,2})?$/, "Enter an amount with up to 9 digits and 2 decimal places.");
const positiveAmount = amountText.refine(
  (value) => /[1-9]/.test(value),
  "Enter an amount greater than zero.",
);
export const staffPreviewDraftSchema = z.object({
  name: z.string().trim().min(1, "Enter the staff name.").max(200),
  phone: z
    .string()
    .trim()
    .regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit Indian mobile number."),
  staffType: z.enum(STAFF_PREVIEW_TYPES),
  payout: z.enum(["Monthly", "Daily"]),
  salary: positiveAmount,
  cycle: z.coerce.number().int().min(1).max(28),
  opening: amountText,
  direction: z.enum(["To Pay", "To Receive"]),
});
export type StaffPreviewDraft = z.infer<typeof staffPreviewDraftSchema>;
export const staffInternationalDraftSchema = staffPreviewDraftSchema.extend({ phone: phoneSchema });
export const staffPaymentPreviewSchema = z.object({
  paymentType: z.enum(["Salary", "Advance", "Collection"]),
  date: calendarDaySchema,
  amount: positiveAmount,
  method: z.enum(["Cash", "Bank", "UPI"]),
  remarks: z.string().trim().max(500, "Use no more than 500 characters."),
});
export type StaffPaymentPreview = z.infer<typeof staffPaymentPreviewSchema>;
export function staffPaymentPreviewForPeriodSchema(firstDay: string, today: string) {
  return staffPaymentPreviewSchema.refine(
    (value) => value.date >= firstDay && value.date <= today,
    { path: ["date"], message: "Choose a date between the staff added date and today." },
  );
}
export const staffSettingsPreviewSchema = z
  .object({
    reminder: z.boolean(),
    reminderTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a valid reminder time."),
    presentDefault: z.boolean(),
    hours: z.coerce.number().int().min(0).max(23),
    minutes: z.coerce.number().int().min(0).max(59),
    weeklyOff: z.array(z.number().int().min(0).max(6)).max(7),
  })
  .refine((value) => value.hours > 0 || value.minutes > 0, {
    path: ["hours"],
    message: "Working time must be greater than zero.",
  });
export type StaffSettingsPreview = z.infer<typeof staffSettingsPreviewSchema>;
export const staffTimePreviewSchema = z
  .object({
    checkIn: z.string(),
    checkOut: z.string(),
  })
  .superRefine((value, ctx) => {
    for (const key of ["checkIn", "checkOut"] as const) {
      if (value[key] && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value[key]))
        ctx.addIssue({ code: "custom", path: [key], message: "Enter a valid time." });
    }
    if (value.checkOut && (!value.checkIn || value.checkOut <= value.checkIn))
      ctx.addIssue({
        code: "custom",
        path: ["checkOut"],
        message:
          "Check out must follow check in on the same day. Overnight shifts are not supported in this preview.",
      });
  });
export type StaffTimePreview = z.infer<typeof staffTimePreviewSchema>;
export const staffOvertimePreviewSchema = z.object({
  minutes: z.coerce.number().int().min(0).max(1440, "Overtime cannot exceed 24 hours."),
});
export type StaffOvertimePreview = z.infer<typeof staffOvertimePreviewSchema>;
