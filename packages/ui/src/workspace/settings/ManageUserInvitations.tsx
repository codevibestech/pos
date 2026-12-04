import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { Link2 } from "lucide-react";
import type { UserInvitation } from "@pos/contracts";
import { Button } from "../../components/Button.tsx";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { Modal } from "../../components/Modal.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useManageUsersWrite, type ManageUsersIntegration } from "./manageUsersData.ts";
import { manageUsersTimestamp } from "./ManageUsersResults.tsx";

export type InvitationDelivery = { invitation: UserInvitation; delivery: { token: string } };
export const invitationStatusLabels: Record<UserInvitation["status"], string> = {
  pending: "Pending", expired: "Expired", accepted: "Accepted", cancelled: "Cancelled",
};

export function ManageInvitationDialog({ integration, invitation, kind, onClose, onComplete }: {
  integration: ManageUsersIntegration;
  invitation: UserInvitation;
  kind: "resend" | "cancel";
  onClose: () => void;
  onComplete: (delivery?: InvitationDelivery) => void;
}) {
  const [intent] = useState(() => ({
    mutationId: uuidv7(), baseVersion: invitation.version, id: invitation.id,
  }));
  const action = useUIAction();
  const write = useManageUsersWrite(integration);
  const confirm = () => {
    void action.run(async () => {
      const { id, ...input } = intent;
      if (kind === "resend") onComplete(await write((client) => client.resend(id, input)));
      else {
        await write((client) => client.cancel(id, input));
        onComplete();
      }
      return true;
    }, intent);
  };

  return (
    <ConfirmationDialog
      title={kind === "resend" ? "Renew invitation link?" : "Cancel invitation?"}
      description={kind === "resend" ? "This generates a new link and invalidates the previous link." : "This disables the invitation link."}
      confirmLabel={kind === "resend" ? "Generate new link" : "Cancel invitation"}
      cancelLabel={kind === "cancel" ? "Keep invitation" : "Cancel"}
      onClose={() => { if (!action.pending) onClose(); }} onConfirm={confirm} pending={action.pending}
    />
  );
}

export function InvitationLinkDialog({ link, invitation, onClose }: {
  link: string;
  invitation: UserInvitation;
  onClose: () => void;
}) {
  const action = useUIAction();
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="Share Invitation" className="add-user-dialog" onClose={onClose}>
      <div className="add-user-form manage-invitation-link">
        <p>Share this link privately with {invitation.displayName}. They must sign in with {invitation.phone} to accept it.</p>
        <label>
          <span className="outlined-field-caption">Invitation link</span>
          <FormInput readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
        </label>
        <p>Expires {manageUsersTimestamp(invitation.expiresAt)}. Generating a new link revokes this one.</p>
        <footer className="add-user-footer">
          <Button type="button" onClick={onClose}>Done</Button>
          <Button type="button" pending={action.pending} onClick={() => { void action.run(async () => {
            await navigator.clipboard.writeText(link);
            setCopied(true);
          }); }}><Link2 size={15} /> Copy link</Button>
        </footer>
        {copied && <p role="status">Invitation link copied.</p>}
      </div>
    </Modal>
  );
}
