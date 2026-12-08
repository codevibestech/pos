import { onlineWorkspaceOperations, onlineWorkspaceRequestSchema, type OnlineWorkspaceArea } from '@pos/contracts';
import type { createApiClient } from './index.ts';

type Client = ReturnType<typeof createApiClient>;
export type OnlineWorkspaceClient<A extends OnlineWorkspaceArea> = Pick<Client[A], (typeof onlineWorkspaceOperations)[A][number] & keyof Client[A]>;
export function createOnlineWorkspaceClient<A extends OnlineWorkspaceArea>(area: A, request: (operation: string, args: unknown[]) => Promise<unknown>): OnlineWorkspaceClient<A> {
  return Object.fromEntries(onlineWorkspaceOperations[area].map(name => [name, (...args: unknown[]) => request(name, args)])) as OnlineWorkspaceClient<A>;
}
export async function executeOnlineWorkspaceRequest(client: Client, input: unknown): Promise<unknown> {
  const request = onlineWorkspaceRequestSchema.parse(input);
  const area = client[request.area] as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;
  return area[request.operation]!(...request.args);
}
