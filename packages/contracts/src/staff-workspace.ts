import { z } from "zod";
import { localWorkspaceScopeSchema } from "./local-storage.ts";
import { onlineWorkspaceOperations } from "./desktop-workspace.ts";

/** Local (offline) Staff operations: the same nine named methods as the Staff API client. */
export const staffWorkspaceOperationSchema = z.enum(onlineWorkspaceOperations.staff);
export type StaffWorkspaceOperation = z.infer<typeof staffWorkspaceOperationSchema>;
export const staffWorkspaceWrites = {
  create: "staff.create",
  update: "staff.update",
  saveAttendance: "staff.attendance",
  saveSettings: "staff.settings",
} as const satisfies Partial<Record<StaffWorkspaceOperation, string>>;
export const staffWorkspaceRequestSchema = z
  .object({
    scope: localWorkspaceScopeSchema,
    operation: staffWorkspaceOperationSchema,
    args: z.array(z.unknown()).max(3),
  })
  .strict();
export type StaffWorkspaceRequest = z.infer<typeof staffWorkspaceRequestSchema>;
