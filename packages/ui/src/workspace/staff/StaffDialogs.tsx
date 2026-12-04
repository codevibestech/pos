import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { Button } from "../../components/Button.tsx";
import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  STAFF_PREVIEW_TYPES,
  staffInternationalDraftSchema,
  staffPreviewDraftSchema,
  staffPaymentPreviewForPeriodSchema,
  staffSettingsPreviewSchema,
  staffTimePreviewSchema,
  staffOvertimePreviewSchema,
  type StaffPreviewDraft,
  type StaffPaymentPreview,
  type StaffSettingsPreview,
  type StaffTimePreview,
  type StaffOvertimePreview,
} from "@pos/contracts";
import { Modal } from "../../components/Modal.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { useUnsavedClose } from "../../hooks/useUnsavedClose.tsx";
import { UnsavedNavigation } from "../../components/UnsavedNavigation.tsx";
import { FormInput, FormSelect, FormTextarea } from "../../components/FormControls.tsx";

type DraftSchema<T> = {
  safeParse: (
    value: unknown,
  ) =>
    | { success: true; data: T }
    | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
};
function DraftDialog<T extends object>({
  title,
  initial,
  schema,
  onSave,
  onClose,
  children,
}: {
  title: string;
  initial: T;
  schema: DraftSchema<T>;
  onSave: (draft: T) => boolean | Promise<boolean>;
  onClose: () => void;
  children: (
    draft: T,
    set: <K extends keyof T>(key: K, value: T[K]) => void,
    field: (key: keyof T, label: string, control: ReactNode) => ReactNode,
  ) => ReactNode;
}) {
  const [draft, setDraft] = useState(initial);
  const [submitted, setSubmitted] = useState(false);
  const [saveError, setSaveError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const errorPrefix = useId();
  const action = useUIAction();
  const revision = useMemo(() => ({}), [draft]);
  const parsed = schema.safeParse(draft);
  const errors =
    !parsed.success && submitted
      ? Object.fromEntries(
          parsed.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
        )
      : {};
  const save = async () => {
    setSubmitted(true);
    const result = schema.safeParse(draft);
    if (!result.success) {
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return false;
    }
    return action.run(async () => {
      setSaveError("");
      try {
        if ((await onSave(result.data)) === false) return false;
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Could not save your changes. Try again.");
        return false;
      }
      onClose();
      return true;
    }, revision);
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const guard = useUnsavedClose({ dirty, savingDisabled: action.pending, onClose, onSave: save });
  const field = (key: keyof T, label: string, control: ReactNode) => {
    const error = errors[String(key)];
    const errorId = `${errorPrefix}-${String(key)}`;
    const annotate = (nodes: ReactNode): ReactNode =>
      Children.map(nodes, (node) => {
        if (!isValidElement<HTMLAttributes<HTMLElement>>(node)) return node;
        if (node.type === FormInput || node.type === FormSelect || node.type === FormTextarea)
          return cloneElement(node, {
            "aria-label": label,
            "aria-invalid": Boolean(error),
            "aria-describedby": error ? errorId : undefined,
          });
        return node.props.children ? cloneElement(node, {}, annotate(node.props.children)) : node;
      });
    return (
      <label className="staff-field" data-invalid={Boolean(error)}>
        <span className="outlined-field-caption" data-persistent>
          {label}
        </span>
        {annotate(control)}
        {error && (
          <small id={errorId} role="alert">
            {error}
          </small>
        )}
      </label>
    );
  };
  return (
    <>
      <Modal
        title={title}
        className="staff-dialog"
        onClose={() => {
          if (!action.pending) guard.requestClose();
        }}
      >
        <WorkspaceForm
          noValidate
          ref={form}
          onSubmit={() => {
            void save();
          }}
        >
          <fieldset disabled={action.pending} className="staff-dialog-body">
            {children(
              draft,
              (key, value) => {
                setSaveError("");
                setDraft((current) => ({ ...current, [key]: value }));
              },
              field,
            )}
            {saveError && <p role="alert" className="staff-note">{saveError}</p>}
          </fieldset>
          <footer>
            <Button type="button" disabled={action.pending} onClick={guard.requestClose}>
              Cancel
            </Button>
            <Button type="submit" className="staff-primary" disabled={action.pending}>
              {action.pending ? "Saving…" : "Save"}
            </Button>
          </footer>
        </WorkspaceForm>
      </Modal>
      {guard.confirmation}
      <UnsavedNavigation
        dirty={dirty && !action.pending}
        onSave={save}
        onDiscard={onClose}
        savingDisabled={action.pending}
      />
    </>
  );
}

export function StaffEditor({
  initial,
  linked = false,
  payMode = "preview",
  ...props
}: {
  initial?: StaffPreviewDraft;
  linked?: boolean;
  payMode?: "preview" | "setup" | "locked";
  onSave: (draft: StaffPreviewDraft) => boolean | Promise<boolean>;
  onClose: () => void;
}) {
  const defaults: StaffPreviewDraft = {
    name: "",
    phone: "",
    staffType: "Staff",
    payout: "Monthly",
    salary: "",
    cycle: 1,
    opening: "0",
    direction: "To Pay",
  };
  const lockTerms = Boolean(initial && payMode !== "setup");
  const international = Boolean(initial?.phone.startsWith("+"));
  return (
    <DraftDialog
      title={initial ? "Edit Staff" : "Add to attendance"}
      initial={initial ?? defaults}
      schema={international ? staffInternationalDraftSchema : staffPreviewDraftSchema}
      {...props}
    >
      {(draft, set, field) => (
        <>
          <div className="staff-fields">
            {field(
              "name",
              "Name *",
              <FormInput
                autoFocus
                autoComplete="name"
                maxLength={200}
                placeholder="Enter staff name"
                value={draft.name}
                onChange={(event) => set("name", event.target.value)}
              />,
            )}
            {field(
              "phone",
              "Mobile number *",
              <div className="staff-input-group">
                {!international && <span>+91</span>}
                <FormInput
                  type="tel"
                  autoComplete={international ? "tel" : "tel-national"}
                  maxLength={international ? 16 : 10}
                  placeholder="9999999999"
                  disabled={linked}
                  value={draft.phone}
                  onChange={(event) => set("phone", event.target.value)}
                />
              </div>,
            )}
            {initial && field(
              "staffType",
              "Staff type",
              <FormSelect
                value={draft.staffType}
                onChange={(event) =>
                  set("staffType", event.target.value as StaffPreviewDraft["staffType"])
                }
              >
                {STAFF_PREVIEW_TYPES.map((type) => (
                  <option key={type}>{type}</option>
                ))}
              </FormSelect>,
            )}
            {field(
              "payout",
              "Salary payout type *",
              <FormSelect
                value={draft.payout}
                disabled={lockTerms}
                onChange={(event) =>
                  set("payout", event.target.value as StaffPreviewDraft["payout"])
                }
              >
                <option>Monthly</option>
                <option>Daily</option>
              </FormSelect>,
            )}
            {field(
              "salary",
              "Salary (₹) *",
              <FormInput
                inputMode="decimal"
                placeholder="Enter salary"
                disabled={payMode === "locked"}
                value={draft.salary}
                onChange={(event) => set("salary", event.target.value)}
              />,
            )}
            {draft.payout === "Monthly" &&
              field(
                "cycle",
                "Salary cycle",
                <FormSelect
                  value={draft.cycle}
                  disabled={lockTerms}
                  onChange={(event) => set("cycle", Number(event.target.value))}
                >
                  {Array.from({ length: 28 }, (_, index) => (
                    <option key={index} value={index + 1}>
                      Date {index + 1} of every month
                    </option>
                  ))}
                </FormSelect>,
              )}
            {field(
              "opening",
              "Outstanding / opening balance (₹)",
              <FormInput
                inputMode="decimal"
                value={draft.opening}
                disabled={lockTerms}
                onChange={(event) => set("opening", event.target.value)}
              />,
            )}
            {field(
              "direction",
              "Opening balance direction",
              <FormSelect
                value={draft.direction}
                disabled={lockTerms}
                onChange={(event) =>
                  set("direction", event.target.value as StaffPreviewDraft["direction"])
                }
              >
                <option>To Pay</option>
                <option>To Receive</option>
              </FormSelect>,
            )}
          </div>
          <aside className="staff-note">
            <strong>Attendance and business access</strong>
            <p>Manage Users controls business access and the mobile number of linked staff.</p>
            {payMode === "locked" && <p>Configured salary terms are read-only.</p>}
            {payMode === "setup" && <p>Enter the initial payroll terms for this staff member.</p>}
          </aside>
        </>
      )}
    </DraftDialog>
  );
}

export function StaffPaymentDialog({
  name,
  initial,
  firstDay,
  today,
  live = false,
  ...props
}: {
  name: string;
  initial: StaffPaymentPreview;
  firstDay: string;
  today: string;
  live?: boolean;
  onSave: (draft: StaffPaymentPreview) => boolean;
  onClose: () => void;
}) {
  const schema = staffPaymentPreviewForPeriodSchema(firstDay, today);
  return (
    <DraftDialog
      title={`${initial.paymentType === "Collection" ? "Collect payment" : "Make payment"} · ${name}`}
      initial={initial}
      schema={schema}
      {...props}
    >
      {(draft, set, field) => (
        <>
          <div className="staff-fields">
            {field(
              "paymentType",
              "Payment type *",
              <FormSelect
                value={draft.paymentType}
                disabled={initial.paymentType === "Collection"}
                onChange={(event) =>
                  set("paymentType", event.target.value as StaffPaymentPreview["paymentType"])
                }
              >
                {initial.paymentType === "Collection" ? (
                  <option>Collection</option>
                ) : (
                  <>
                    <option>Salary</option>
                    <option>Advance</option>
                  </>
                )}
              </FormSelect>,
            )}
            {field(
              "date",
              "Date *",
              <FormInput
                type="date"
                min={firstDay}
                max={today}
                value={draft.date}
                onChange={(event) => set("date", event.target.value)}
              />,
            )}
            {field(
              "amount",
              "Amount (₹) *",
              <FormInput
                autoFocus
                inputMode="decimal"
                value={draft.amount}
                onChange={(event) => set("amount", event.target.value)}
              />,
            )}
            {field(
              "method",
              "Payment method",
              <FormSelect
                value={draft.method}
                onChange={(event) =>
                  set("method", event.target.value as StaffPaymentPreview["method"])
                }
              >
                <option>Cash</option>
                <option>Bank</option>
                <option>UPI</option>
              </FormSelect>,
            )}
          </div>
          {field(
            "remarks",
            "Remarks (optional)",
            <FormTextarea
              maxLength={500}
              rows={3}
              placeholder="Enter remarks"
              value={draft.remarks}
              onChange={(event) => set("remarks", event.target.value)}
            />,
          )}
          <aside className="staff-note">
            {live
              ? "Payment posting is unavailable. You can review and validate a draft here."
              : "Preview only. Payments only change this session’s preview balance. No money is transferred or expense created."}
          </aside>
        </>
      )}
    </DraftDialog>
  );
}

export function StaffSettingsDialog({
  initial,
  live = false,
  ...props
}: {
  initial: StaffSettingsPreview;
  live?: boolean;
  onSave: (draft: StaffSettingsPreview) => boolean | Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <DraftDialog
      title="Attendance Settings"
      initial={initial}
      schema={staffSettingsPreviewSchema}
      {...props}
    >
      {(draft, set, field) => (
        <>
          <label className="staff-toggle">
            Enable daily attendance reminder
            <FormInput
              type="checkbox"
              role="switch"
              checked={draft.reminder}
              onChange={(event) => set("reminder", event.target.checked)}
            />
          </label>
          {draft.reminder &&
            field(
              "reminderTime",
              "Reminder time",
              <FormInput
                type="time"
                value={draft.reminderTime}
                onChange={(event) => set("reminderTime", event.target.value)}
              />,
            )}
          <p className="staff-muted">
            {live ? "Reminder controls are available for preview only." : "Reminder preference only; notifications are not sent in preview."}
          </p>
          <label className="staff-toggle">
            Mark present by default
            <FormInput
              type="checkbox"
              role="switch"
              checked={draft.presentDefault}
              onChange={(event) => set("presentDefault", event.target.checked)}
            />
          </label>
          <h3>Working hours in a shift</h3>
          <div className="staff-fields">
            {field(
              "hours",
              "Hours",
              <FormInput
                type="number"
                min={0}
                max={23}
                value={draft.hours}
                onChange={(event) => set("hours", Number(event.target.value))}
              />,
            )}
            {field(
              "minutes",
              "Minutes",
              <FormInput
                type="number"
                min={0}
                max={59}
                value={draft.minutes}
                onChange={(event) => set("minutes", Number(event.target.value))}
              />,
            )}
          </div>
          <h3>Weekly off</h3>
          <div className="staff-days">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => (
              <Button
                type="button"
                key={day}
                aria-pressed={draft.weeklyOff.includes(index)}
                onClick={() =>
                  set(
                    "weeklyOff",
                    draft.weeklyOff.includes(index)
                      ? draft.weeklyOff.filter((value) => value !== index)
                      : [...draft.weeklyOff, index],
                  )
                }
              >
                {day}
              </Button>
            ))}
          </div>
          <p className="staff-muted">
            Defaults apply from each staff member’s added date, through today. Manual marks take
            priority; future dates stay unmarked.
          </p>
        </>
      )}
    </DraftDialog>
  );
}

export function StaffTimeDialog({
  initial,
  ...props
}: {
  initial: StaffTimePreview;
  onSave: (draft: StaffTimePreview) => boolean | Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <DraftDialog
      title="Check in / Check out"
      initial={initial}
      schema={staffTimePreviewSchema}
      {...props}
    >
      {(draft, set, field) => (
        <>
          <div className="staff-fields">
            {field(
              "checkIn",
              "Check in",
              <FormInput
                autoFocus
                type="time"
                value={draft.checkIn}
                onChange={(event) => set("checkIn", event.target.value)}
              />,
            )}
            {field(
              "checkOut",
              "Check out",
              <FormInput
                type="time"
                value={draft.checkOut}
                onChange={(event) => set("checkOut", event.target.value)}
              />,
            )}
          </div>
          <Button
            type="button"
            className="staff-link"
            onClick={() => {
              set("checkIn", "");
              set("checkOut", "");
            }}
          >
            Reset time
          </Button>
          <p className="staff-muted">
            Same-day shifts only. Time entry does not capture location or change attendance status.
          </p>
        </>
      )}
    </DraftDialog>
  );
}

export function StaffOvertimeDialog({
  initial,
  ...props
}: {
  initial: StaffOvertimePreview;
  onSave: (draft: StaffOvertimePreview) => boolean | Promise<boolean>;
  onClose: () => void;
}) {
  return (
    <DraftDialog
      title="Add Overtime"
      initial={initial}
      schema={staffOvertimePreviewSchema}
      {...props}
    >
      {(draft, set, field) => (
        <>
          {field(
            "minutes",
            "Overtime (minutes)",
            <FormInput
              type="number"
              min={0}
              max={1440}
              autoFocus
              value={draft.minutes}
              onChange={(event) => set("minutes", Number(event.target.value))}
            />,
          )}
          <p className="staff-muted">
            Time is recorded for the selected date. Overtime pay calculation is not available in
            preview.
          </p>
        </>
      )}
    </DraftDialog>
  );
}
