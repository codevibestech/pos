import { Button, WorkspaceFilterSection, useUIAction, toast } from "@pos/ui";
import { useAuth } from "@pos/ui/auth";
import { desktopAuth } from "../../platform/auth";

/** Account-level refresh is available even before a business has been selected. */
export function RefreshBusinessAccess() {
  const { reload } = useAuth();
  const action = useUIAction();
  return (
    <WorkspaceFilterSection label="Business access" className="px-4 py-2 text-sm">
      <Button
        variant="neutral"
        pending={action.pending}
        onClick={() => {
          void action.run(async () => {
            await desktopAuth.refreshMemberships();
            await reload();
            toast.success("Business access refreshed.");
            return false;
          });
        }}
      >
        Refresh business access
      </Button>
      <p>
        After accepting an invitation in the Web app, refresh to update your business list. A
        connection is required.
      </p>
    </WorkspaceFilterSection>
  );
}
