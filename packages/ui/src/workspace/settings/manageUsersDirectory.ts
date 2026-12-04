import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { invitationsQuerySchema, uuidSchema, type InvitationsQuery, type Member, type MembersQuery, type Role, type UserInvitation } from "@pos/contracts";
import { useDebouncedSearch } from "../../hooks/useDebouncedSearch.ts";
import { workspaceReadPolicy } from "../readPolicy.ts";
import { manageUsersKey, type ManageUsersIntegration } from "./manageUsersData.ts";

type InvitationStatus = NonNullable<InvitationsQuery["status"]>;
export type UserDirectoryEntry =
  | { kind: "member"; record: Member }
  | { kind: "invitation"; record: UserInvitation; listPage: number; listStatus: InvitationStatus };
export type UserDetailSelection =
  | { kind: "member"; id: string }
  | { kind: "invitation"; id: string; listPage: number; listStatus: InvitationStatus };

export const directoryStatuses = [
  { value: "current", label: "Current users" },
  { value: "active", label: "Joined users" },
  { value: "pending", label: "Pending invitation" },
  { value: "revoked", label: "Revoked users" },
  { value: "expired", label: "Expired invitation" },
  { value: "cancelled", label: "Cancelled invitation" },
  { value: "accepted", label: "Accepted invitation" },
] as const;

type DirectoryStatus = (typeof directoryStatuses)[number]["value"];
const collator = new Intl.Collator("en-IN", { sensitivity: "base" });
const detailKeys = ["member", "invitation", "invitationPage", "invitationStatus"] as const;

export function directoryEntryName(entry: UserDirectoryEntry) {
  return entry.record.displayName ?? entry.record.phone;
}

export function directoryEntryKey(entry: UserDirectoryEntry) {
  return `${entry.kind}:${entry.record.id}`;
}

export function parseUserDetailSelection(params: URLSearchParams): UserDetailSelection | null {
  const member = uuidSchema.safeParse(params.get("member"));
  if (member.success) return { kind: "member", id: member.data };
  const invitation = uuidSchema.safeParse(params.get("invitation"));
  if (!invitation.success) return null;
  const list = invitationsQuerySchema.safeParse({
    page: params.get("invitationPage") ?? undefined,
    status: params.get("invitationStatus") ?? undefined,
  });
  return list.success ? {
    kind: "invitation", id: invitation.data, listPage: list.data.page, listStatus: list.data.status,
  } : null;
}

export function userDetailSearch(params: URLSearchParams, entry?: UserDirectoryEntry) {
  const next = new URLSearchParams(params);
  for (const key of detailKeys) next.delete(key);
  if (!entry) return next;
  next.delete("selected");
  next.delete("invite");
  next.set(entry.kind, entry.record.id);
  if (entry.kind === "invitation") {
    next.set("invitationPage", String(entry.listPage));
    next.set("invitationStatus", entry.listStatus);
  }
  return next;
}

function nextDirectoryPage({ page, pageSize, totalCount }: { page: number; pageSize: number; totalCount: number }) {
  return page < 1_000_000 && page * pageSize < totalCount ? page + 1 : undefined;
}

export function useManageUsersDirectory(integration: ManageUsersIntegration, enabled: boolean) {
  const [query, setQuery] = useState("");
  const search = useDebouncedSearch(query);
  const [status, setStatus] = useState<DirectoryStatus>("current");
  const [role, setRole] = useState<Role>();
  const [sort, setSort] = useState<"asc" | "desc">("asc");
  const term = search?.toLowerCase() ?? "";
  const includesMembers = status === "current" || status === "active" || status === "revoked";
  const invitationStatus = status === "current" ? "pending" : includesMembers ? null : status;
  const memberFilters = {
    search, role, status: status === "revoked" ? "revoked" : "active", sortBy: "name", sortOrder: sort,
  } satisfies MembersQuery;
  const key = manageUsersKey(integration.scope);
  const members = useInfiniteQuery({
    ...workspaceReadPolicy,
    queryKey: [...key, "directory", "members", memberFilters],
    enabled: enabled && includesMembers,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => integration.read((client) => client.list({ ...memberFilters, page: pageParam })),
    getNextPageParam: nextDirectoryPage,
  });
  const invitations = useInfiniteQuery({
    ...workspaceReadPolicy,
    queryKey: [...key, "directory", "invitations", invitationStatus],
    enabled: enabled && invitationStatus !== null,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => integration.read((client) => client.invitations({
      status: invitationStatus ?? "pending", page: pageParam,
    })),
    getNextPageParam: nextDirectoryPage,
  });
  const memberEntries = includesMembers ? (members.data?.pages ?? []).flatMap((page) =>
    page.members.map((record) => ({ kind: "member" as const, record }))) : [];
  const invitationEntries = invitationStatus ? (invitations.data?.pages ?? []).flatMap((page) =>
    page.invitations.map((record) => ({ kind: "invitation" as const, record, listPage: page.page, listStatus: invitationStatus }))) : [];
  const visibleInvitations = invitationEntries.filter(({ record }) => (!role || record.role === role) &&
    (!term || record.displayName.toLowerCase().includes(term) || record.phone.includes(term)));
  const entries = [...new Map([...memberEntries, ...visibleInvitations].map((entry) => [directoryEntryKey(entry), entry])).values()];
  entries.sort((first, second) =>
    (collator.compare(directoryEntryName(first), directoryEntryName(second)) || directoryEntryKey(first).localeCompare(directoryEntryKey(second)))
      * (sort === "asc" ? 1 : -1));

  return {
    entries, invitationEntries, invitationStatus, query, setQuery, status, setStatus, role, setRole, sort,
    toggleSort: () => setSort((value) => value === "asc" ? "desc" : "asc"),
    memberRequest: includesMembers ? members : null,
    invitationRequest: invitationStatus ? invitations : null,
    canLoadMore: Boolean((includesMembers && members.hasNextPage) || (invitationStatus && invitations.hasNextPage)),
    moreInvitations: Boolean(invitationStatus && invitations.hasNextPage),
    loadingMore: members.isFetchingNextPage || invitations.isFetchingNextPage,
    loadMore: () => {
      if (includesMembers && members.hasNextPage) void members.fetchNextPage({ cancelRefetch: false });
      if (invitationStatus && invitations.hasNextPage) void invitations.fetchNextPage({ cancelRefetch: false });
    },
  };
}

export type UserDirectory = ReturnType<typeof useManageUsersDirectory>;
