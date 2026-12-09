import { USER_INVITATION_ROUTE, uuidSchema } from "@pos/contracts";
import type { createApiClient } from "./index.ts";

export function workspaceWebUrl(origin: string, path: string) {
  if (!origin)
    throw new Error("Configure the public Web origin before opening or sharing Web links.");
  const base = new URL(origin);
  if (
    !["https:", "http:"].includes(base.protocol) ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !path.startsWith("/") ||
    path.startsWith("//")
  )
    throw new Error("Configure a valid HTTP(S) Web origin.");
  return new URL(path, base.origin).href;
}
export function userInvitationUrl(origin: string, id: string, token: string) {
  const link = new URL(
    workspaceWebUrl(origin, USER_INVITATION_ROUTE.replace(":id", uuidSchema.parse(id))),
  );
  link.hash = new URLSearchParams({ token }).toString();
  return link.href;
}

/** Validate delivery configuration before issuing or rotating an invitation.
 * Otherwise a successful write could be followed by a render-time link error. */
export function guardInvitationLinks<
  T extends Pick<ReturnType<typeof createApiClient>["manageUsers"], "invite" | "resend">,
>(client: T, link: (id: string, token: string) => string): T {
  return {
    ...client,
    invite: (...args: Parameters<T["invite"]>) => {
      link(args[0].id, "configuration-check");
      return client.invite(args[0]);
    },
    resend: (...args: Parameters<T["resend"]>) => {
      link(args[0], "configuration-check");
      return client.resend(args[0], args[1]);
    },
  };
}
