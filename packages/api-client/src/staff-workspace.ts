import * as C from "@pos/contracts";
import type { createApiClient } from "./index.ts";

type StaffClient = ReturnType<typeof createApiClient>["staff"];
/**
 * The Staff API client's methods over a local workspace transport (desktop IPC),
 * so the shared Staff screen works offline. Responses are validated like HTTP ones.
 */
export function createStaffWorkspaceClient(
  request: (operation: C.StaffWorkspaceOperation, args: unknown[]) => Promise<unknown>,
): StaffClient {
  return {
    list: async (input = {}) =>
      C.staffListResponseSchema.parse(await request("list", [C.staffListQuerySchema.parse(input)])),
    create: async (input) =>
      C.staffMemberSchema.parse(await request("create", [C.createStaffSchema.parse(input)])),
    get: async (staffId) => C.staffMemberSchema.parse(await request("get", [staffId])),
    update: async (staffId, input) =>
      C.staffMemberSchema.parse(
        await request("update", [staffId, C.updateStaffSchema.parse(input)]),
      ),
    daily: async (input) =>
      C.staffDailyResponseSchema.parse(
        await request("daily", [C.staffDailyQuerySchema.parse(input)]),
      ),
    attendance: async (staffId, month) =>
      C.staffAttendanceResponseSchema.parse(await request("attendance", [staffId, month])),
    saveAttendance: async (staffId, date, input) =>
      C.staffAttendanceEntrySchema.parse(
        await request("saveAttendance", [staffId, date, C.putStaffAttendanceSchema.parse(input)]),
      ),
    settings: async () => C.staffSettingsResponseSchema.parse(await request("settings", [])),
    saveSettings: async (input) =>
      C.staffSettingsResponseSchema.parse(
        await request("saveSettings", [C.putStaffSettingsSchema.parse(input)]),
      ),
  };
}
