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
    enrolledOn: date,
    inactiveOn: null,
    version: 1,
    pay: { payout: "Monthly", salaryPaise: 900000, cycleDay: 1, openingBalancePaise: 0 },
  };
  const day = {
    date,
    code: "P",
    checkIn: "09:00",
    checkOut: "18:00",
    overtimeMinutes: 0,
    version: 1,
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
    "Version changed, staff is inactive, staff ID or mobile already exists, or the mutation ID was used for a different write. Reload on stale version, reactivate before marking attendance, or correct duplicate inputs. Reuse a mutation ID only for the exact original request.",
    "conflict",
    "Reload the record before editing. Current version is 1.",
  );
  const paths: RouteConfig[] = [
    {
      method: "get",
      path: path("collection"),
      summary: "List staff in the selected business",
      description:
        "Use on the staff directory. Send filters and keep them unchanged when following nextOffset. Returns current staff terms and lifecycle status.",
      request: { query: staffListQuerySchema },
      responses: { 200: response(staffListResponseSchema, { staff: [staff], nextOffset: null }) },
    },
    {
      method: "post",
      path: path("collection"),
      summary: "Enroll a staff member",
      description:
        "Create a payroll staff record. Use the returned id and version for edits and attendance. Enrollment takes effect today in India.",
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
        "Returns staff enrolled by the selected date, their saved marks, and counts across all matching staff before pagination. Status filters use current staff status. No payroll balance is calculated. Keep filters and date when following nextOffset.",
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
      description: "Call before editing to get baseVersion and current lifecycle status.",
      request: { params: staffIdParamsSchema },
      responses: { 200: response(staffMemberSchema, staff) },
    },
    {
      method: "patch",
      path: path("member"),
      summary: "Edit, deactivate or reactivate staff",
      description:
        "Send changed directory fields or set status to inactive or active. Inactive staff retain attendance history. Salary and opening balance are captured at enrollment.",
      request: {
        params: staffIdParamsSchema,
        body: body(updateStaffSchema, {
          mutationId: deactivateMutation,
          baseVersion: 1,
          changes: { status: "inactive" },
        }),
      },
      responses: {
        200: response(staffMemberSchema, {
          ...staff,
          status: "inactive",
          inactiveOn: date,
          version: 2,
        }),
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
        "Replace the complete day for an active staff member from enrollment through today. Time and overtime require Present or Half Day. Check-out must be later than check-in on the same day. Clear by sending null for code and both times and zero overtime. Use the returned version for the next edit.",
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
                clear: {
                  value: {
                    mutationId: clearMutation,
                    baseVersion: 1,
                    code: null,
                    checkIn: null,
                    checkOut: null,
                    overtimeMinutes: 0,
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
