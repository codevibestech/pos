import { ManageUsersView, CAReportsSharingView, AsyncError } from "@pos/ui";
import { useAuth } from "@pos/ui/auth";
import { userInvitationUrl, guardInvitationLinks } from "@pos/api-client";
import { desktopOnlineClient } from "../../platform/online";
import { RefreshBusinessAccess } from "../../components/auth/RefreshBusinessAccess";

function invitationLink(id: string, token: string) {
  try {
    return userInvitationUrl(import.meta.env.VITE_WEB_ORIGIN ?? "", id, token);
  } catch {
    throw new Error(
      "Set DESKTOP_WEB_ORIGIN to your Web app’s HTTP(S) origin in the root .env, then rebuild desktop before creating or renewing invitation links.",
    );
  }
}

export default function ManageUsers() {
  const { context, session } = useAuth();
  if (!context?.businessId)
    return (
      <>
        <RefreshBusinessAccess />
        <AsyncError title="Select a business to manage users." />
      </>
    );
  const client = desktopOnlineClient(context, "manageUsers");
  return (
    <>
      <RefreshBusinessAccess />
      <ManageUsersView
        integration={{
          scope: context.userId + ":" + context.businessId,
          businessName:
            session?.businesses.find((row) => row.id === context.businessId)?.name ??
            "Selected business",
          read: (work) => work(client),
          write: (work) => work(guardInvitationLinks(client, invitationLink)),
          invitationLink,
        }}
      />
    </>
  );
}
export function DesktopCAReportsSharing() {
  const { context } = useAuth();
  return (
    <CAReportsSharingView
      manageUsersHref="/app/settings/users"
      addCAHref={context?.role === "owner" ? "/app/settings/users?invite=ca" : undefined}
    />
  );
}
