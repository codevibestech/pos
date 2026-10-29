export type UserRole = "ADMIN" | "SALESMAN" | "STORE_MANAGER" | "ACCOUNTANT";

export type Permission =
  | "MANAGE_USERS"
  | "MANAGE_PRODUCTS"
  | "MANAGE_PARTIES"
  | "CREATE_INVOICES"
  | "VIEW_REPORTS"
  | "MANAGE_SETTINGS";

export interface PermissionState {
  permissions: Permission[];
  isLoading: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  permissionState: PermissionState;
}
