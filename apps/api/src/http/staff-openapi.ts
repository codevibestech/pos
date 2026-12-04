import type { OpenAPIRegistry, RouteConfig } from "@asteasolutions/zod-to-openapi";
import {
  apiRoutes,
  createStaffSchema,
  openApiPath,
  putStaffAttendanceSchema,
  putStaffSettingsSchema,
  staffAttendanceEntrySchema,
  staffAttendanceParamsSchema,
  staffAttendanceQuerySchema,
  staffAttendanceResponseSchema,
  staffDailyQuerySchema,
  staffDailyResponseSchema,
  staffIdParamsSchema,
  staffListQuerySchema,
  staffListResponseSchema,
  staffMemberSchema,
  staffSettingsResponseSchema,
  updateStaffSchema,
} from "@pos/contracts";
import { z } from "zod";

const staffErrorSchema = z.object({
  error: z.object({
    code: z.string().describe("Machine-readable API error code."),
    message: z
      .string()
      .optional()
      .describe("Error text, when the failure is not a field validation error."),
    issues: z
      .array(
        z
          .object({
            code: z.string().describe("Validator rule that failed."),
            path: z
              .array(z.union([z.string(), z.number()]))
              .describe(
                "Nested request field names or array positions. An empty path points to the request root.",
              ),
            message: z.string().describe("Explanation for the invalid field."),
          })
          .passthrough()
          .describe("Rule-specific details may accompany a validation issue."),
      )
      .optional()
      .describe("Validation problems, present for validation_failed."),
  }),
});

export function registerStaffPaths(registry: OpenAPIRegistry) {
  const staffId = "01900000-0000-7000-8000-000000000001";
  const enrollMutation = "01900000-0000-7000-8000-000000000002";
  const deactivateMutation = "01900000-0000-7000-8000-000000000003";
  const markMutation = "01900000-0000-7000-8000-000000000004";
  const clearMutation = "01900000-0000-7000-8000-000000000005";
  const settingsMutation = "01900000-0000-7000-8000-000000000006";
  const date = "2026-12-03";
  const staff = {
    id: staffId,
    name: "Example staff",
    phone: "+919000000001",
    staffType: "Staff",
    status: "active",
    source: "manual",
    enrolledOn: date,
    inactiveOn: null,
    version: 1,
    pay: { payout: "Monthly", salaryPaise: 900000, cycleDay: 1, openingBalancePaise: 0 },
  };
  const managedStaff = {
    ...staff,
    id: "01900000-0000-7000-8000-000000000007",
    phone: "+919000000002",
    source: "manage_users",
    pay: null,
  };
  const day = {
    date,
    code: "P",
    checkIn: "09:00",
    checkOut: "18:00",
    overtimeMinutes: 0,
    overtime: null,
    version: 1,
  };
  const fixedOvertime = { type: "fixed", fixedAmountPaise: 1500 };
  const multiplierOvertime = { type: "hourly_multiplier", multiplier: 1.5 };
  const customOvertime = { type: "hourly_custom", hourlyRatePaise: 5000 };
  const overtimeMutation = "01900000-0000-7000-8000-000000000009";
  const overtimeRequest = {
    baseVersion: 1,
    code: "P",
    checkIn: day.checkIn,
    checkOut: day.checkOut,
  };
  const clearedDay = { ...day, code: null, checkIn: null, checkOut: null, version: 2 };
  const settings = { presentDefault: false, shiftMinutes: 480, weeklyOff: [0] };
  const updatedSettings = { ...settings, shiftMinutes: 420 };
  const path = (key: Exclude<keyof typeof apiRoutes.staff, "base">) =>
    openApiPath(apiRoutes.staff, key);
  const content = (schema: z.ZodTypeAny, example?: unknown) => ({
    "application/json": { schema, example },
  });
  const body = (schema: z.ZodTypeAny, example: unknown) => ({
    required: true,
    content: content(schema, example),
  });
  const response = (schema: z.ZodTypeAny, example: unknown) => ({
    description: "The requested data",
    content: content(schema, example),
  });
  const error = (description: string, code: string, message: string) => ({
    description,
    content: content(staffErrorSchema, { error: { code, message } }),
  });
  const common = {
    400: {
      description:
        "validation_failed for invalid fields or unexpected query parameters, or bad_request for a day outside the enrollment-to-today range. Correct the input.",
      content: {
        "application/json": {
          schema: staffErrorSchema,
          examples: {
            invalidField: {
              value: {
                error: {
                  code: "validation_failed",
                  issues: [
                    {
                      code: "custom",
                      path: ["checkOut"],
                      message: "Check out must follow check in on the same day.",
                    },
                  ],
                },
              },
            },
            outsidePeriod: {
              value: {
                error: {
                  code: "bad_request",
                  message: "Choose a date from enrollment through today",
                },
              },
            },
          },
        },
      },
    },
    401: error(
      "Missing or invalid business access token. Sign in again.",
      "unauthorized",
      "Missing bearer token",
    ),
    403: error(
      "forbidden requires current owner membership. business_required means select a business. membership_revoked means access changed and the session is stale.",
      "forbidden",
      "Requires role: owner",
    ),
    404: error(
      "The business or named staff record is unavailable in the selected business.",
      "not_found",
      "Staff member not found",
    ),
    500: error(
      "Unexpected server failure. For a write, retry with the original mutation ID and payload if the result is uncertain.",
      "internal_error",
      "Something went wrong",
    ),
    503: error(
      "Database unavailable. Retry reads normally. Retry writes with the original mutation ID and payload.",
      "database_unavailable",
      "Database connection interrupted. Retry the same operation with its original mutationId and payload; do not create a new operation.",
    ),
  };
  const conflict = error(
    "Version changed, staff is inactive, staff ID or mobile already exists, an overtime multiplier needs salary setup, priced overtime must be explicitly updated or removed, payroll terms are already configured, a membership controls the mobile or status, or the mutation ID was used for a different write. Reload on stale version, reactivate before marking attendance, or correct duplicate inputs. Reuse a mutation ID only for the exact original request.",
    "conflict",
    "Reload the record before editing. Current version is 1.",
  );
  const paths: RouteConfig[] = [
    {
      method: "get",
      path: path("collection"),
      summary: "List staff in the selected business",
      description:
        "Use on the staff directory. Send filters and keep them unchanged when following nextOffset. Returns manually added staff and active Staff memberships by default. A membership-only record has pay: null. Use its id for attendance and opening its profile.",
      request: { query: staffListQuerySchema },
      responses: {
        200: response(staffListResponseSchema, { staff: [staff, managedStaff], nextOffset: null }),
      },
    },
    {
      method: "post",
      path: path("collection"),
      summary: "Enroll a staff member",
      description:
        "Create a payroll staff record. Use the returned id and version for edits and attendance. Enrollment takes effect today in India. If the mobile already appears from Manage Users, open that record and use PATCH to set initial payroll terms.",
      request: {
        body: body(createStaffSchema, {
          id: staffId,
          name: staff.name,
          phone: "9000000001",
          staffType: "Staff",
          pay: staff.pay,
          mutationId: enrollMutation,
        }),
      },
      responses: { 201: response(staffMemberSchema, staff), 409: conflict },
    },
    {
      method: "get",
      path: path("daily"),
      summary: "Read the daily attendance roster",
      description:
        "Returns staff enrolled by the selected date, their saved marks, and counts across all matching staff before pagination. Status filters use current staff status. Staff from Manage Users appear even before pay is configured. No payroll balance is calculated. Keep filters and date when following nextOffset.",
      request: { query: staffDailyQuerySchema },
      responses: {
        200: response(staffDailyResponseSchema, {
          date,
          rows: [{ staff, attendance: day }],
          totals: { P: 1, A: 0, HD: 0, PL: 0, WO: 0 },
          nextOffset: null,
        }),
      },
    },
    {
      method: "get",
      path: path("member"),
      summary: "Read one staff profile",
      description:
        "Call before editing to get baseVersion, current lifecycle status and whether pay needs setup.",
      request: { params: staffIdParamsSchema },
      responses: { 200: response(staffMemberSchema, staff) },
    },
    {
      method: "patch",
      path: path("member"),
      summary: "Edit, deactivate or reactivate staff",
      description:
        "Send changed directory fields or set status to inactive or active for manual staff. Use Manage Users to remove an active Staff membership from attendance. Mobile is fixed for linked records. Send changes.pay only to set initial pay for a record whose pay is null. Attendance history is retained.",
      request: {
        params: staffIdParamsSchema,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: updateStaffSchema,
              examples: {
                deactivateManualStaff: {
                  value: {
                    mutationId: deactivateMutation,
                    baseVersion: 1,
                    changes: { status: "inactive" },
                  },
                },
                setUpPayroll: {
                  value: {
                    mutationId: "01900000-0000-7000-8000-000000000008",
                    baseVersion: 1,
                    changes: { pay: staff.pay },
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        200: {
          description: "Updated staff profile",
          content: {
            "application/json": {
              schema: staffMemberSchema,
              examples: {
                deactivated: {
                  value: { ...staff, status: "inactive", inactiveOn: date, version: 2 },
                },
                payrollConfigured: {
                  value: { ...managedStaff, source: "linked", pay: staff.pay, version: 2 },
                },
              },
            },
          },
        },
        409: conflict,
      },
    },
    {
      method: "get",
      path: path("attendance"),
      summary: "Read saved attendance for a staff month",
      description:
        "A missing date has no saved entry and uses baseVersion zero for a first save. A cleared entry stays in the response with its current version and a null code.",
      request: { params: staffIdParamsSchema, query: staffAttendanceQuerySchema },
      responses: { 200: response(staffAttendanceResponseSchema, { entries: [day] }) },
    },
    {
      method: "put",
      path: path("day"),
      summary: "Save or clear one manual attendance day",
      description:
        "Owner-only workflow: GET /staff/{staffId} to read salary setup, GET /staff/attendance-settings to read the business shift, and GET /staff/{staffId}/attendance?month=YYYY-MM to read the day version (use baseVersion 0 when no day exists). Then send the complete day with a fresh mutationId to this endpoint. The response contains the saved version; use it as baseVersion for the next edit. Replace the complete day for an active staff member from enrollment through today. Time and priced overtime require Present or Half Day. Check-out must be later than check-in on the same day. Set fixed overtime with zero minutes or hourly overtime with 1 to 1440 minutes. A salary multiplier uses the current configured salary and shift, with a 30-day divisor for monthly pay. Custom hourly and fixed amounts can be entered before salary setup. The server rounds the amount once to the nearest paise and saves the pricing used. Omit overtime to retain existing pricing with the same duration on a Present or Half Day. Send overtime: null and zero minutes to remove pricing and duration. To clear the whole day, also send null for code and both times.",
      request: {
        params: staffAttendanceParamsSchema,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: putStaffAttendanceSchema,
              examples: {
                present: {
                  value: {
                    mutationId: markMutation,
                    baseVersion: 0,
                    code: "P",
                    checkIn: day.checkIn,
                    checkOut: day.checkOut,
                    overtimeMinutes: 0,
                  },
                },
                hourlyMultiplier: {
                  value: {
                    ...overtimeRequest,
                    mutationId: overtimeMutation,
                    overtimeMinutes: 60,
                    overtime: multiplierOvertime,
                  },
                },
                hourlyCustom: {
                  value: {
                    ...overtimeRequest,
                    mutationId: "01900000-0000-7000-8000-000000000010",
                    overtimeMinutes: 30,
                    overtime: customOvertime,
                  },
                },
                fixedAmount: {
                  value: {
                    ...overtimeRequest,
                    mutationId: "01900000-0000-7000-8000-000000000011",
                    overtimeMinutes: 0,
                    overtime: fixedOvertime,
                  },
                },
                clear: {
                  value: {
                    mutationId: clearMutation,
                    baseVersion: 1,
                    code: null,
                    checkIn: null,
                    checkOut: null,
                    overtimeMinutes: 0,
                    overtime: null,
                  },
                },
              },
            },
          },
        },
      },
      responses: {
        200: {
          description: "Saved or cleared day. Use its version for the next edit.",
          content: {
            "application/json": {
              schema: staffAttendanceEntrySchema,
              examples: {
                present: { value: day },
                cleared: { value: clearedDay },
                hourlyMultiplier: {
                  value: {
                    ...day,
                    version: 2,
                    overtimeMinutes: 60,
                    overtime: {
                      ...multiplierOvertime,
                      hourlyRatePaise: 5625,
                      amountPaise: 5625,
                      salaryPaise: 900000,
                      payout: "Monthly",
                      shiftMinutes: 480,
                    },
                  },
                },
                hourlyCustom: {
                  value: {
                    ...day,
                    version: 2,
                    overtimeMinutes: 30,
                    overtime: { ...customOvertime, amountPaise: 2500 },
                  },
                },
                fixedAmount: {
                  value: { ...day, version: 2, overtime: { ...fixedOvertime, amountPaise: 1500 } },
                },
              },
            },
          },
        },
        409: conflict,
      },
    },
    {
      method: "get",
      path: path("settings"),
      summary: "Read attendance settings",
      description:
        "Load settings and their version before opening the settings editor. Version zero is returned with defaults when the business has never saved settings.",
      responses: { 200: response(staffSettingsResponseSchema, { version: 0, settings }) },
    },
    {
      method: "put",
      path: path("settings"),
      summary: "Save attendance settings",
      description:
        "Replace attendance preferences using the last version. Saves preferences for future use. No attendance is generated and past days are not changed.",
      request: {
        body: body(putStaffSettingsSchema, {
          mutationId: settingsMutation,
          baseVersion: 0,
          settings: updatedSettings,
        }),
      },
      responses: {
        200: response(staffSettingsResponseSchema, { version: 1, settings: updatedSettings }),
        409: conflict,
      },
    },
  ];
  for (const operation of paths) {
    registry.registerPath({
      ...operation,
      tags: ["Staff"],
      security: [{ bearerAuth: [] }],
      description:
        operation.description +
        " Requires a business Bearer token with current owner membership. Responses use Cache-Control: no-store.",
      responses: { ...common, ...operation.responses },
    });
  }
}
