import { useMemo, useRef, useState, type ComponentProps } from "react";
import { uuidv7 } from "uuidv7";
import { contactPhoneSchema, createUserInvitationSchema, emailSchema, isPhoneInputEdit, loginPhoneInputSchema } from "@pos/contracts";
import { Check, CircleHelp } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { PendingButton } from "../../components/AsyncState.tsx";
import { DescriptionSelect } from "../../components/DescriptionSelect.tsx";
import { FormInput, FormSelect } from "../../components/FormControls.tsx";
import { Modal } from "../../components/Modal.tsx";
import { UserRolesDialog } from "../../components/UserRolesDialog.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { PREVIEW_ACCOUNTANT_ROLE, PREVIEW_USER_ROLE_OPTIONS } from "../../referenceUserRoles.ts";
import type { ActionResult } from "../types.ts";
import "./add-user-dialog.css";

type UserDraft = { name: string; phone: string; role: string; email: string | null };
type RoleOptions = ComponentProps<typeof DescriptionSelect>["options"];
const optionalEmail = emailSchema.nullable();
const previewInviteRoles: RoleOptions = [
  ...PREVIEW_USER_ROLE_OPTIONS,
  { id: "Admin", label: "Admin" },
  PREVIEW_ACCOUNTANT_ROLE,
];

export default function AddUserDialog({ businessName, onClose, onSave, editingUser, caRole, live }: {
  businessName: string;
  editingUser?: { name: string; phone: string; roleLabel: string } | undefined;
  caRole?: RoleOptions[number] | undefined;
  live?: { roles: RoleOptions };
  onClose: () => void;
  onSave?: (draft: UserDraft, identity: { id: string; membershipId: string; mutationId: string }) => ActionResult;
}) {
  const action = useUIAction();
  const form = useRef<HTMLFormElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const phoneInput = useRef<HTMLInputElement>(null);
  const emailInput = useRef<HTMLInputElement>(null);
  const initialRole = editingUser?.roleLabel ?? caRole?.id ?? "";
  const [name, setName] = useState(editingUser?.name ?? "");
  const [phone, setPhone] = useState(editingUser?.phone ?? "");
  const [email, setEmail] = useState("");
  const [selectedRole, setSelectedRole] = useState(initialRole);
  const role = caRole?.id ?? selectedRole;
  const readOnly = !onSave;
  const [submitted, setSubmitted] = useState(false);
  const [showRoleHelp, setShowRoleHelp] = useState(false);
  const identity = useMemo(() => ({ id: uuidv7(), membershipId: uuidv7(), mutationId: uuidv7() }), [name, phone, email, role]);
  const roleOptions = live?.roles ?? (editingUser
    ? PREVIEW_USER_ROLE_OPTIONS.some((option) => option.id === initialRole)
      ? PREVIEW_USER_ROLE_OPTIONS
      : [...PREVIEW_USER_ROLE_OPTIONS, { id: initialRole, label: initialRole }]
    : previewInviteRoles);
  const parsedName = createUserInvitationSchema.shape.displayName.safeParse(name);
  const parsedPhone = (live ? loginPhoneInputSchema : contactPhoneSchema).safeParse(phone);
  const parsedEmail = optionalEmail.safeParse(email.trim() || null);
  const validRole = Boolean(caRole) || roleOptions.some((option) => option.id === role);
  const title = editingUser ? "Edit User" : "Add User";
  const nameError = submitted && !editingUser && !parsedName.success ? "Enter a name with 1 to 200 characters." : "";
  const phoneError = submitted && !editingUser && !parsedPhone.success ? parsedPhone.error.issues[0]?.message : "";
  const emailError = submitted && !parsedEmail.success ? "Enter a valid email address." : "";

  async function saveUser() {
    if (!onSave) return false;
    setSubmitted(true);
    if (!editingUser && !parsedName.success) {
      nameInput.current?.focus();
      return false;
    }
    if (!editingUser && !parsedPhone.success) {
      phoneInput.current?.focus();
      return false;
    }
    if (!validRole) {
      form.current?.querySelector<HTMLButtonElement>('button[aria-label="User Role"]')?.focus();
      return false;
    }
    if (!parsedEmail.success) {
      emailInput.current?.focus();
      return false;
    }
    return action.run(async () => {
      return onSave({
        name: editingUser?.name ?? parsedName.data ?? "",
        phone: editingUser?.phone ?? parsedPhone.data ?? "",
        role,
        email: parsedEmail.data,
      }, identity);
    }, identity);
  }

  const dirty = name !== (editingUser?.name ?? "") || phone !== (editingUser?.phone ?? "") || role !== initialRole || email !== "";
  const closeGuard = useUnsavedClose({
    dirty,
    onClose: () => { if (!action.pending) onClose(); },
    onSave: saveUser,
    savingDisabled: action.pending,
  });
  return (
    <>
      <Modal title={title} className="add-user-dialog" onClose={closeGuard.requestClose}>
        <WorkspaceForm inert={action.pending} ref={form}
          className={caRole || editingUser ? "add-user-form add-user-form--compact" : "add-user-form"}
          onSubmit={saveUser} onSaved={onClose}>
          <div className="add-user-fields">
            <label>
              <span className="outlined-field-caption">Name</span>
              <FormInput ref={nameInput} disabled={Boolean(editingUser)} autoFocus={!editingUser} required maxLength={200}
                autoComplete="name" placeholder="Enter user's name" value={name}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={Boolean(nameError)} aria-describedby={nameError ? "add-user-name-error" : undefined} />
              {nameError && <small id="add-user-name-error" className="add-user-error">{nameError}</small>}
            </label>
            <label>
              <span className="outlined-field-caption">Mobile Number</span>
              <FormInput ref={phoneInput} disabled={Boolean(editingUser)} required type="tel" maxLength={16}
                autoComplete="tel" placeholder="Enter user's mobile number" value={phone}
                onChange={(event) => { if (isPhoneInputEdit(event.target.value)) setPhone(event.target.value); }}
                aria-invalid={Boolean(phoneError)} aria-describedby={phoneError ? "add-user-phone-error" : undefined} />
              {phoneError && <small id="add-user-phone-error" className="add-user-error">{phoneError}</small>}
            </label>
            <div className="add-user-role-field">
              <DescriptionSelect outlined label="User Role" disabled={readOnly}
                error={submitted && !validRole ? "Select a user role." : undefined}
                value={role} onChange={setSelectedRole} options={caRole ? [{ id: caRole.id, label: "CA" }] : roleOptions} />
            </div>
            {caRole && live && <label>
              <span className="outlined-field-caption">Email ID (Optional)</span>
              <FormInput ref={emailInput} aria-label="Email ID (Optional)" type="email" maxLength={254} autoComplete="email" placeholder="name@example.com"
                value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? "add-user-email-error" : undefined} />
              {emailError && <small id="add-user-email-error" className="add-user-error" role="alert">{emailError}</small>}
            </label>}
            {!editingUser && <label title="Switch businesses to invite a user to a different business.">
              <span className="outlined-field-caption">Business</span>
              <FormSelect disabled aria-label="Business" value="current"><option value="current">{businessName}</option></FormSelect>
            </label>}
          </div>
          {!live && editingUser && role === "Partner" && (
            <div className="edit-user-permission">Access to all features except settings <Check size={16} aria-hidden="true" /></div>
          )}
          {live && editingUser && role === "staff" && <StaffRoleDetails pendingInvitation={readOnly} />}
          {readOnly && <p className="add-user-role-help" id="invitation-edit-help">
            Role changes are available after the invitation is accepted.
          </p>}
          {caRole ? live && <p className="add-user-role-note">
            Save to create a link you can share with your CA. Automatic report sending is currently unavailable.
          </p> : <div className="add-user-role-note">
            {live && !editingUser ? "Save to create a link you can share. " : null}
            {!live ? `To know more about ${role || "Admin"}’s permissions click ` : null}
            <Button type="button" aria-expanded={showRoleHelp} aria-haspopup="dialog" onClick={() => setShowRoleHelp(true)}>
              User Roles <CircleHelp size={15} />
            </Button>
          </div>}
          <footer className="add-user-footer">
            <Button type="button" onClick={closeGuard.requestClose}>Cancel</Button>
            <PendingButton pending={action.pending} type="submit"
              disabled={readOnly || Boolean(caRole && (!name.trim() || !phone.trim()))}
              aria-describedby={readOnly ? "invitation-edit-help" : undefined}>Save</PendingButton>
          </footer>
        </WorkspaceForm>
      </Modal>
      {closeGuard.confirmation}
      {showRoleHelp && <UserRolesDialog referenceOnly={Boolean(live)} onClose={() => setShowRoleHelp(false)} />}
    </>
  );
}

function StaffRoleDetails({ pendingInvitation }: { pendingInvitation: boolean }) {
  return (
    <dl className="edit-user-permission edit-user-capabilities" aria-label="Staff access">
      <div><dt>Mark &amp; view attendance</dt><dd>{pendingInvitation ? "Requires active membership" : "Staff Attendance"}</dd></div>
      <div><dt>View &amp; download payslips</dt><dd>Unavailable</dd></div>
      <div><dt>Geo-tracking</dt><dd>Unavailable</dd></div>
      <div><dt>Take orders from the Staff App</dt><dd>Unavailable</dd></div>
    </dl>
  );
}
