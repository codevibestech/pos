import { z } from "zod";

/** Legacy roles remain valid; their existing behavior is preserved. */
export const ROLES = ["owner", "manager", "staff", "partner", "salesman_edit", "salesman_view", "delivery", "stock_manager", "accountant"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;
// Ownership cannot be assigned through ordinary user-management endpoints.
export const ASSIGNABLE_ROLES = ["manager", "staff", "partner", "salesman_edit", "salesman_view", "delivery", "stock_manager", "accountant"] as const;
export const assignableRoleSchema = z.enum(ASSIGNABLE_ROLES);
export const USER_ROLE_CATALOG = [
  { id: "owner", label: "Owner", assignable: false, legacy: false },
  { id: "partner", label: "Partner", assignable: true, legacy: false },
  { id: "salesman_edit", label: "Salesperson (with edit access)", assignable: true, legacy: false },
  { id: "salesman_view", label: "Salesperson (without edit access)", assignable: true, legacy: false },
  { id: "delivery", label: "Delivery person", assignable: true, legacy: false },
  { id: "stock_manager", label: "Stock manager", assignable: true, legacy: false },
  { id: "accountant", label: "Accountant / CA", assignable: true, legacy: false },
  { id: "manager", label: "Manager", assignable: true, legacy: true },
  { id: "staff", label: "Staff", assignable: true, legacy: true },
] as const satisfies ReadonlyArray<{ id: Role; label: string; assignable: boolean; legacy: boolean }>;
