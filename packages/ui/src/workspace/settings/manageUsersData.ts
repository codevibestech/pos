import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, type createApiClient } from "@pos/api-client";
import { USER_ROLE_CATALOG, type Role } from "@pos/contracts";
import { workspaceReadPolicy } from "../readPolicy.ts";

type ManageUsersClient = Omit<ReturnType<typeof createApiClient>["manageUsers"], 'accept'>;
export type ManageUsersIntegration = {
  scope: string;
  businessName: string;
  read: <T>(work: (client: ManageUsersClient) => Promise<T>) => Promise<T>;
  write: <T>(work: (client: ManageUsersClient) => Promise<T>) => Promise<T>;
  invitationLink: (id: string, token: string) => string;
};

export function manageUsersKey(scope: string) {
  return ["manage-users", scope] as const;
}

export function useManageUsersQuery<T>(
  integration: ManageUsersIntegration, key: readonly unknown[],
  work: (client: ManageUsersClient) => Promise<T>, options: { enabled?: boolean; staleTime?: number } = {},
) {
  return useQuery({
    ...workspaceReadPolicy,
    ...options,
    queryKey: [...manageUsersKey(integration.scope), ...key],
    queryFn: () => integration.read(work),
  });
}

export function useManageUsersWrite(integration: ManageUsersIntegration) {
  const cache = useQueryClient();
  const refresh = () => cache.invalidateQueries({ queryKey: manageUsersKey(integration.scope) });
  return async <T>(work: (client: ManageUsersClient) => Promise<T>): Promise<T> => {
    let result: T;
    try {
      result = await integration.write(work);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        void refresh();
        if (error.message.startsWith("Record changed;")) {
          throw new Error("This record changed. Close this dialog and reopen it to review the latest version.");
        }
      }
      throw error;
    }
    await refresh();
    return result;
  };
}

const roleLabels = new Map<Role, string>(USER_ROLE_CATALOG.map((role) => [role.id, role.label]));
export function userRoleLabel(role: Role) {
  return roleLabels.get(role) ?? role;
}
