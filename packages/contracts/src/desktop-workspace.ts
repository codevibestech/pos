import { z } from 'zod';
import { uuidSchema } from './primitives.ts';

/** Named operations only; native bridges never accept URLs, tokens or callbacks. */
export const onlineWorkspaceOperations = {
  account: ['profile', 'updateProfile'],
  manageUsers: ['self', 'list', 'get', 'roles', 'summary', 'patch', 'revoke', 'invitations', 'invite', 'resend', 'cancel', 'activities', 'activityStats'],
  staff: ['list', 'create', 'get', 'update', 'daily', 'attendance', 'saveAttendance', 'settings', 'saveSettings'],
  bankAccounts: ['list', 'get', 'paymentQr'],
  invoiceSettings: ['current', 'catalogs'],
  onlineStore: ['current', 'patch', 'catalog'],
  onlineOrders: ['list', 'detail', 'cancel', 'invoicePreview', 'invoice'],
} as const;
export const workspaceActorScopeSchema = z.object({ userId: uuidSchema, businessId: uuidSchema.nullable() }).strict();
export type WorkspaceActorScope = z.infer<typeof workspaceActorScopeSchema>;
export type OnlineWorkspaceArea = keyof typeof onlineWorkspaceOperations;
const variants = Object.entries(onlineWorkspaceOperations).map(([area, operations]) => z.object({
  area: z.literal(area as OnlineWorkspaceArea),
  operation: z.enum(operations as unknown as [string, ...string[]]),
  scope: workspaceActorScopeSchema,
  args: z.array(z.unknown()).max(3),
}).strict());
export const onlineWorkspaceRequestSchema = z.union(variants as [typeof variants[number], typeof variants[number], ...typeof variants[number][]]);
export type OnlineWorkspaceRequest = z.infer<typeof onlineWorkspaceRequestSchema>;
