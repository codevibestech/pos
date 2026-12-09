import { z } from "zod";
import { calendarDaySchema } from "./payment-preview.ts";
import { loginPhoneInputSchema, phoneSchema, uuidSchema } from "./primitives.ts";
import { STAFF_PREVIEW_TYPES } from "./staff-preview.ts";

const id = uuidSchema.toLowerCase();
const version = z.number().int().min(0).max(2147483646);
const baseVersion = version.describe(
  "Version from the last read. Use zero for a record that has never been saved.",
);
const mutationId = id.describe(
  "New client-generated UUID for a write. Retry the same payload with the same UUID.",
);
const day = calendarDaySchema
  .refine((value) => !value.startsWith("0000"), "Use a positive year")
  .describe("India calendar date in YYYY-MM-DD.");
const name = z.string().trim().min(1).max(200).describe("Staff display name, 1 to 200 characters.");
const staffType = z
  .enum(STAFF_PREVIEW_TYPES)
  .describe("Staff directory category. It grants no sign-in or business permissions.");
const status = z
  .enum(["active", "inactive"])
  .describe("Active staff can receive attendance marks. Inactive staff retain their history.");
const pay = z
  .object({
    payout: z
      .enum(["Monthly", "Daily"])
      .describe("Whether the agreed rate is per month or per day."),
    salaryPaise: z
      .number()
      .int()
      .min(1)
      .max(99999999999)
      .describe("Agreed salary in paise per payout unit."),
    cycleDay: z.number().int().min(1).max(28).describe("Day each monthly salary cycle starts."),
    openingBalancePaise: z
      .number()
      .int()
      .min(-99999999999)
      .max(99999999999)
      .describe(
        "Opening balance in paise. Positive means payable, negative means receivable, zero means neither.",
      ),
  })
  .strict();
const identity = z.object({ name, staffType });
export const staffIdParamsSchema = z
  .object({ staffId: id.describe("Staff ID from the staff directory.") })
  .strict();
export const staffMemberSchema = identity
  .extend({
    id: id.describe("Stable staff ID."),
    phone: phoneSchema.describe("Staff mobile in normalized international format."),
    status,
    enrolledOn: day.describe("Server-assigned India enrollment date."),
    inactiveOn: day
      .nullable()
      .describe("India date the staff member was deactivated, or null when active."),
    source: z
      .enum(["manual", "manage_users", "linked"])
      .default("manual")
      .describe(
        "manual is an independent Add Staff record, manage_users is a membership with no payroll setup, and linked is a membership with configured payroll terms. The server returns this field.",
      ),
    pay: pay
      .nullable()
      .describe(
        "Agreed payroll terms and opening balance, or null until the owner sets them up for a Manage Users staff member.",
      ),
    version: version.describe("Current staff version. Send as baseVersion on updates."),
  })
  .strict();
export const createStaffSchema = identity
  .extend({
    id: id.describe("New client-generated UUID for the staff record."),
    mutationId,
    phone: loginPhoneInputSchema.describe("Indian mobile. Ten digits are normalized with +91."),
    pay,
  })
  .strict();
export const updateStaffSchema = z
  .object({
    mutationId,
    baseVersion,
    changes: identity
      .extend({
        phone: loginPhoneInputSchema,
        status,
        pay: pay.describe(
          "Initial payroll terms for a Manage Users staff member whose current pay is null.",
        ),
      })
      .partial()
      .strict()
      .refine((value) => Object.keys(value).length > 0, "Send at least one change.")
      .describe(
        "Only send fields to change. Use pay for the initial setup of an attendance-only staff member.",
      ),
  })
  .strict();
export const staffListQuerySchema = z
  .object({
    status: z
      .enum(["active", "inactive", "all"])
      .default("active")
      .describe("Filter staff by lifecycle status."),
    staffType: staffType.optional(),
    q: z.string().trim().max(100).optional().describe("Literal substring of staff name or mobile."),
    offset: z.coerce
      .number()
      .int()
      .min(0)
      .max(100000)
      .default(0)
      .describe("Count of matching records to skip."),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(25)
      .describe("Maximum records returned."),
  })
  .strict();
export const staffListResponseSchema = z
  .object({
    staff: z.array(staffMemberSchema).describe("Matching staff, sorted by name and then ID."),
    nextOffset: z
      .number()
      .int()
      .nonnegative()
      .nullable()
      .describe("Offset for the next page, or null on the final page."),
  })
  .strict();

const code = z
  .enum(["P", "A", "HD", "PL", "WO"])
  .describe("P present, A absent, HD half day, PL paid leave, WO weekly off.");
const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .nullable()
  .describe("Required local India time in HH:mm format, or null to clear the time.");
const overtimeInputPaise = z
  .number()
  .int()
  .min(1)
  .max(99999999999)
  .describe("Positive whole-number amount in paise, from 1 through 99,999,999,999.");
const overtimeFixed = z
  .object({
    type: z.literal("fixed").describe("A fixed overtime amount without a recorded duration."),
    fixedAmountPaise: overtimeInputPaise.describe("Owner-entered total in paise."),
  })
  .strict();
const overtimeCustom = z
  .object({
    type: z.literal("hourly_custom").describe("Hourly overtime at a rate entered by the owner."),
    hourlyRatePaise: overtimeInputPaise.describe("Owner-entered hourly rate in paise."),
  })
  .strict();
const overtimeMultiplier = z
  .object({
    type: z
      .literal("hourly_multiplier")
      .describe("Hourly overtime at a multiple of the base hourly salary."),
    multiplier: z
      .union([z.literal(1), z.literal(1.5), z.literal(2)])
      .describe("One, one and a half, or two times the base hourly rate."),
  })
  .strict();
export const staffOvertimeInputSchema = z.discriminatedUnion("type", [
  overtimeFixed,
  overtimeCustom,
  overtimeMultiplier,
]);
export const staffOvertimeSnapshotSchema = z.discriminatedUnion("type", [
  overtimeFixed.extend({
    amountPaise: z
      .number()
      .int()
      .nonnegative()
      .safe()
      .describe("Saved fixed overtime amount in paise."),
  }),
  overtimeCustom.extend({
    amountPaise: z
      .number()
      .int()
      .nonnegative()
      .safe()
      .describe("Saved hourly overtime amount in paise, rounded once for the entered duration."),
  }),
  overtimeMultiplier.extend({
    amountPaise: z
      .number()
      .int()
      .nonnegative()
      .safe()
      .describe("Saved overtime amount in paise, rounded once for the entered duration."),
    hourlyRatePaise: z
      .number()
      .int()
      .nonnegative()
      .safe()
      .describe(
        "Display rate in paise per hour. The server calculates the amount from the unrounded rate.",
      ),
    salaryPaise: pay.shape.salaryPaise.describe(
      "Agreed rate used at save time in paise per payout unit.",
    ),
    payout: pay.shape.payout.describe(
      "Salary basis used at save time. Monthly uses a 30-day divisor, Daily uses the configured daily rate.",
    ),
    shiftMinutes: z
      .number()
      .int()
      .min(1)
      .max(1439)
      .describe("Business shift duration in minutes used at save time."),
  }),
]);
export type StaffOvertimeSnapshot = z.output<typeof staffOvertimeSnapshotSchema>;

const attendance = z
  .object({
    code: code.nullable().describe("Manual attendance mark, or null after clearing it."),
    checkIn: time,
    checkOut: time,
    overtimeMinutes: z
      .number()
      .int()
      .min(0)
      .max(1440)
      .describe(
        "Manually recorded overtime in whole minutes. Hourly overtime needs a positive duration; fixed overtime uses zero.",
      ),
  })
  .strict();
export const staffAttendanceParamsSchema = staffIdParamsSchema.extend({ date: day });
export const staffAttendanceEntrySchema = attendance.extend({
  date: day,
  overtime: staffOvertimeSnapshotSchema
    .nullable()
    .default(null)
    .describe(
      "Saved overtime terms and price. Null means no priced overtime, including earlier duration-only records.",
    ),
  version: version.describe("Saved day version. Send as baseVersion when editing."),
});
const putStaffAttendanceObject = attendance.extend({
  mutationId,
  baseVersion,
  overtime: staffOvertimeInputSchema
    .nullable()
    .optional()
    .describe(
      "Set priced overtime, send null and zero duration to remove it, or omit to preserve existing pricing with the same duration. A duration-only mark can be saved when no price has been set.",
    ),
});
type AttendanceRuleInput = z.output<typeof putStaffAttendanceObject>;
function attendanceRules(value: AttendanceRuleInput, ctx: z.RefinementCtx) {
  if (
    value.code !== "P" &&
    value.code !== "HD" &&
    (value.checkIn || value.checkOut || value.overtimeMinutes || value.overtime)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["code"],
      message: "Time and overtime require Present or Half Day.",
    });
  }
  const requiresZero = value.overtime === null || value.overtime?.type === "fixed";
  if (
    (requiresZero && value.overtimeMinutes !== 0) ||
    (value.overtime && value.overtime.type !== "fixed" && value.overtimeMinutes === 0)
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["overtimeMinutes"],
      message: requiresZero
        ? "Use zero minutes when fixing an overtime amount or removing overtime."
        : "Hourly overtime requires at least one minute.",
    });
  }
  if (value.checkOut && (!value.checkIn || value.checkOut <= value.checkIn)) {
    ctx.addIssue({
      code: "custom",
      path: ["checkOut"],
      message: "Check out must follow check in on the same day.",
    });
  }
}
export const putStaffAttendanceSchema = putStaffAttendanceObject.superRefine(attendanceRules);
/** Offline upload form of a day write: the PUT body plus the India date it saves. */
export const staffAttendanceCommandSchema = putStaffAttendanceObject
  .extend({ date: day })
  .strict()
  .superRefine(attendanceRules);
export const staffAttendanceQuerySchema = z
  .object({
    month: z
      .string()
      .regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/)
      .describe("India calendar month in YYYY-MM."),
  })
  .strict();
export const staffDailyQuerySchema = staffListQuerySchema.extend({ date: day });
export const staffDailyResponseSchema = z
  .object({
    date: day,
    rows: z
      .array(
        z
          .object({
            staff: staffMemberSchema,
            attendance: staffAttendanceEntrySchema
              .nullable()
              .describe("Saved entry or null when this day was never saved."),
          })
          .strict(),
      )
      .describe("Page of matching staff and day entries."),
    totals: z
      .object({
        P: z.number().int().nonnegative().describe("Present count."),
        A: z.number().int().nonnegative().describe("Absent count."),
        HD: z.number().int().nonnegative().describe("Half Day count."),
        PL: z.number().int().nonnegative().describe("Paid Leave count."),
        WO: z.number().int().nonnegative().describe("Weekly Off count."),
      })
      .strict()
      .describe("Counts across all matching staff before pagination. Excludes unmarked days."),
    nextOffset: staffListResponseSchema.shape.nextOffset,
  })
  .strict();
export const staffAttendanceResponseSchema = z
  .object({
    entries: z
      .array(staffAttendanceEntrySchema)
      .describe(
        "Saved manual day entries, including clears, ordered by date. Missing dates have no saved entry.",
      ),
  })
  .strict();

export const staffSettingsValuesSchema = z
  .object({
    presentDefault: z
      .boolean()
      .describe("Saved preference for presence defaults. This API does not generate attendance."),
    shiftMinutes: z.number().int().min(1).max(1439).describe("Working minutes in one shift."),
    weeklyOff: z
      .array(z.number().int().min(0).max(6))
      .max(7)
      .refine((value) => new Set(value).size === value.length, "Weekdays must be unique.")
      .describe("Weekly rest days, Sunday 0 through Saturday 6."),
  })
  .strict();
export const defaultStaffSettings = { presentDefault: false, shiftMinutes: 480, weeklyOff: [0] };
export const staffSettingsResponseSchema = z
  .object({
    version: version.describe(
      "Settings version. Zero means business defaults have not been saved.",
    ),
    settings: staffSettingsValuesSchema,
  })
  .strict();
export const putStaffSettingsSchema = z
  .object({ mutationId, baseVersion, settings: staffSettingsValuesSchema })
  .strict();

export type StaffListInput = z.input<typeof staffListQuerySchema>;
export type StaffDailyInput = z.input<typeof staffDailyQuerySchema>;
export type CreateStaffInput = z.input<typeof createStaffSchema>;
export type UpdateStaffInput = z.input<typeof updateStaffSchema>;
export type PutStaffAttendanceInput = z.input<typeof putStaffAttendanceSchema>;
export type PutStaffSettingsInput = z.input<typeof putStaffSettingsSchema>;

// Offline workspace (desktop) records and upload commands.
/** Local record ID for one saved attendance day, matching the API's `staffId/date` resource key. */
export const staffDayRecordId = (staffId: string, date: string) => `${staffId}/${date}`;
export const staffDayRecordIdSchema = z
  .string()
  .regex(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/\d{4}-\d{2}-\d{2}$/,
    "Use staffId/YYYY-MM-DD.",
  );
/** One saved attendance day as a downloadable record. */
export const staffAttendanceRecordSchema = staffAttendanceEntrySchema
  .extend({ staffId: id.describe("Staff the day belongs to.") })
  .strict();
export type StaffAttendanceRecord = z.output<typeof staffAttendanceRecordSchema>;
/** Days a registered device may backdate an offline-created staff member's enrollment. */
export const STAFF_OFFLINE_ENROLLMENT_DAYS = 7;
/**
 * Upload form of Add Staff from a registered device. enrolledOn is the India date the
 * owner added the staff member offline. The API accepts it only from today back
 * STAFF_OFFLINE_ENROLLMENT_DAYS days, so attendance marked offline before upload stays valid.
 */
export const offlineCreateStaffSchema = createStaffSchema
  .extend({
    enrolledOn: day.describe(
      "India date the staff member was added offline. From today back 7 days; never in the future.",
    ),
  })
  .strict();
export type OfflineCreateStaffInput = z.input<typeof offlineCreateStaffSchema>;
export const staffCommandOperations = [
  "staff.create",
  "staff.update",
  "staff.attendance",
  "staff.settings",
] as const;
export function isStaffCommand(operation: string) {
  return (staffCommandOperations as readonly string[]).includes(operation);
}
export type StaffMemberRecord = z.output<typeof staffMemberSchema>;
export type StaffAttendanceWrite = z.output<typeof putStaffAttendanceSchema>;
