import { Button } from "../../components/Button.tsx";
import { useState } from "react";
import { uuidv7 } from "uuidv7";
import { Link } from "react-router-dom";
import { Clock3, Plus, Settings, Users } from "lucide-react";
import {
  STAFF_ATTENDANCE_OPTIONS,
  STAFF_PREVIEW_TYPES,
  type StaffAttendanceCode,
  type StaffPreviewDraft,
  type StaffPaymentPreview,
  type StaffSettingsPreview,
  type StaffTimePreview,
} from "@pos/contracts";
import { formatINR, formatScaledInteger, parseExactScaledDecimal, sumPaise } from "@pos/domain";
import { StaffDetail } from "./StaffDetail.tsx";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { ConfirmationDialog } from "../../components/ConfirmationDialog.tsx";
import {
  StaffEditor,
  StaffPaymentDialog,
  StaffSettingsDialog,
  StaffTimeDialog,
  StaffOvertimeDialog,
} from "./StaffDialogs.tsx";
import "./staff-attendance.css";
import { FormInput, FormSelect } from "../../components/FormControls.tsx";

type StaffRow = StaffPreviewDraft & { id: string; active: boolean; added: string };
type Attendance = StaffTimePreview & { status?: StaffAttendanceCode; overtime: number };
type Payment = StaffPaymentPreview & { staffId: string; id: string };
const blankAttendance: Attendance = { checkIn: "", checkOut: "", overtime: 0 };
const paise = (text: string) => parseExactScaledDecimal(text, 2) ?? 0;
const localDay = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const displayDay = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const balanceFor = (staff: StaffRow, payments: Payment[], date: string) =>
  sumPaise([
    staff.added <= date ? paise(staff.opening) * (staff.direction === "To Pay" ? 1 : -1) : 0,
    ...payments
      .filter((payment) => payment.staffId === staff.id && payment.date <= date)
      .map((payment) => paise(payment.amount) * (payment.paymentType === "Collection" ? 1 : -1)),
  ]);

/** Isolated session preview. No role/membership or financial API writes. */
export function StaffAttendanceView() {
  const staffLifecycleAction = useUIAction();
  const today = localDay(new Date());
  const [day, setDay] = useState(today);
  const [period, setPeriod] = useState("today");
  const [filter, setFilter] = useState("All");
  const [staff, setStaff] = useState<StaffRow[]>(() => [
    {
      id: uuidv7(),
      name: "Demo Staff",
      phone: "9000000000",
      staffType: "Staff",
      payout: "Monthly",
      salary: "8000",
      cycle: 1,
      opening: "0",
      direction: "To Pay",
      active: true,
      added: today,
    },
  ]);
  const [attendance, setAttendance] = useState<Record<string, Attendance>>({});
  const [payments, setPayments] = useState<Payment[]>([]);
  const [settings, setSettings] = useState<StaffSettingsPreview>({
    reminder: false,
    reminderTime: "10:00",
    presentDefault: false,
    hours: 8,
    minutes: 0,
    weeklyOff: [0],
  });
  const [editor, setEditor] = useState<StaffRow | "new" | null>(null);
  const [paymentStaff, setPaymentStaff] = useState<StaffRow | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [deletedIds, setDeletedIds] = useState<string[]>([]);
  const [deleteStaff, setDeleteStaff] = useState<StaffRow | null>(null);
  const [timeStaff, setTimeStaff] = useState<StaffRow | null>(null);
  const [overtimeStaff, setOvertimeStaff] = useState<StaffRow | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const log = (message: string) => {
    setNotice(message);
  };
  const readAttendance = (row: StaffRow, date = day): Attendance => {
    const value = attendance[`${row.id}:${date}`];
    const eligible = row.active && date >= row.added && date <= today;
    const defaultStatus = eligible
      ? settings.weeklyOff.includes(new Date(`${date}T12:00:00`).getDay())
        ? "WO"
        : settings.presentDefault
          ? "P"
          : undefined
      : undefined;
    return { ...blankAttendance, ...(defaultStatus ? { status: defaultStatus } : {}), ...value };
  };
  const updateAttendance = (row: StaffRow, patch: Partial<Attendance>, date = day) => {
    setAttendance((current) => ({
      ...current,
      [`${row.id}:${date}`]: { ...readAttendance(row, date), ...patch },
    }));
    log(`${row.name}: attendance updated for ${displayDay(date)}.`);
    return true;
  };
  const visible = staff.filter((row) =>
    deletedIds.includes(row.id)
      ? false
      : filter === "Deactivated Staff"
        ? !row.active
        : row.active && (filter === "All" || filter === row.staffType),
  );
  const selected = staff.find((row) => row.id === detail);
  const hasStaff = staff.some((row) => !deletedIds.includes(row.id));
  const showBalance = (value: number) => (
    <span className="staff-balance">
      {formatINR(Math.abs(value))}
      {value !== 0 && <small>{value > 0 ? "To pay" : "To receive"}</small>}
    </span>
  );
  const editableDay = day <= today;
  return (
    <section className="staff-page" aria-labelledby="staff-title">
      {!selected && (
        <>
          <header className="staff-header">
            <div>
              <h1 id="staff-title">Staff Attendance and Payroll</h1>
              <span className="staff-preview-badge">Session preview</span>
            </div>
            <div className="staff-header-actions">
              <Button
                type="button"
                title="Attendance Settings"
                aria-label="Attendance Settings"
                onClick={() => setSettingsOpen(true)}
              >
                <Settings size={17} />
              </Button>
            </div>
          </header>
          <div className="staff-body">
            <p className="staff-preview-info">
              Preview only. Changes reset when you leave this page; no payroll or expense entries
              are saved.
            </p>
            <div className="staff-summary">
              {STAFF_ATTENDANCE_OPTIONS.map((option) => (
                <div key={option.code} className={`staff-stat staff-status-${option.code}`}>
                  <span>
                    {option.label} ({option.code})
                  </span>
                  <strong>
                    {visible.filter((row) => readAttendance(row).status === option.code).length}
                  </strong>
                </div>
              ))}
            </div>
            <div className="staff-toolbar">
              <span>
                {day === today ? "Today · " : ""}
                {displayDay(day)}
              </span>
              <label className="staff-toolbar-select">
                <span className="sr-only">Attendance date range</span>
                <FormSelect
                  value={period}
                  onChange={(event) => {
                    const next = event.target.value;
                    setPeriod(next);
                    if (next === "today") setDay(today);
                    if (next === "yesterday") {
                      const date = new Date();
                      date.setDate(date.getDate() - 1);
                      setDay(localDay(date));
                    }
                  }}
                >
                  <option value="today">Today</option>
                  <option value="yesterday">Yesterday</option>
                  <option value="custom">Choose date</option>
                </FormSelect>
              </label>
              {period === "custom" && (
                <label>
                  <span className="sr-only">Attendance date</span>
                  <FormInput
                    type="date"
                    aria-label="Attendance date"
                    required
                    max={today}
                    value={day}
                    onChange={(event) => {
                      if (event.target.value) setDay(event.target.value);
                    }}
                  />
                </label>
              )}
              <label>
                <span className="sr-only">Staff type</span>
                <FormSelect
                  aria-label="Staff type"
                  value={filter}
                  onChange={(event) => setFilter(event.target.value)}
                >
                  <option value="All">All staff types</option>
                  {STAFF_PREVIEW_TYPES.map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                  <option>Deactivated Staff</option>
                </FormSelect>
              </label>
              <div className="staff-toolbar-actions">
                <Button type="button" className="staff-primary" onClick={() => setEditor("new")}>
                  <Plus size={15} />
                  Add Staff
                </Button>
              </div>
            </div>
            <p className="staff-live-message" role="status">
              {notice}
            </p>
            <TableRegion
              className="staff-table-region"
              role="region"
              aria-label="Staff attendance table"
              tabIndex={0}
            >
              <table className="staff-table">
                <thead>
                  <tr>
                    <th>Staff Name</th>
                    <th title="Requires payroll accrual integration">Last Month Due</th>
                    <th>
                      Balance <small>as of selected date</small>
                    </th>
                    <th>Attendance</th>
                    <th>Check In — Check Out</th>
                    <th>Geo-Location</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const record = readAttendance(row);
                    const canMark = editableDay && row.active && day >= row.added;
                    return (
                      <tr
                        key={row.id}
                        className="staff-clickable-row"
                        tabIndex={0}
                        onClick={(event) => {
                          if (!(event.target as HTMLElement).closest("button,a,input,select"))
                            setDetail(row.id);
                        }}
                        onKeyDown={(event) => {
                          if (
                            event.target === event.currentTarget &&
                            ["Enter", " "].includes(event.key)
                          ) {
                            event.preventDefault();
                            setDetail(row.id);
                          }
                        }}
                      >
                        <td>
                          <Button
                            type="button"
                            className="staff-name"
                            onClick={() => setDetail(row.id)}
                          >
                            {row.name}
                          </Button>
                          <small>
                            {row.phone} · {row.staffType}
                            {!row.active ? " · Inactive" : ""}
                          </small>
                        </td>
                        <td>
                          <span title="Payroll accrual is not connected">—</span>
                        </td>
                        <td>{showBalance(balanceFor(row, payments, day))}</td>
                        <td>
                          <div className="staff-attendance-actions">
                            {(["P", "A"] as const).map((code) => (
                              <Button
                                type="button"
                                key={code}
                                title={`${code === "P" ? "Present" : "Absent"} · ${row.name}`}
                                aria-label={`${code === "P" ? "Present" : "Absent"} for ${row.name}`}
                                aria-pressed={record.status === code}
                                disabled={!canMark}
                                className={
                                  record.status === code ? `staff-status-${code} selected` : ""
                                }
                                onClick={() => updateAttendance(row, { status: code })}
                              >
                                {code}
                              </Button>
                            ))}
                            {canMark && (
                              <ActionMenu
                                label={`More attendance options for ${row.name}`}
                                trigger={<span>···</span>}
                                actions={[
                                  ...STAFF_ATTENDANCE_OPTIONS.filter(
                                    (option) => option.code !== "P" && option.code !== "A",
                                  ).map((option) => ({
                                    label: option.label,
                                    onClick: () => {
                                      updateAttendance(row, { status: option.code });
                                    },
                                  })),
                                  { label: "Add Overtime", onClick: () => setOvertimeStaff(row) },
                                  {
                                    label: "Reset to default",
                                    onClick: () => {
                                      setAttendance((current) => {
                                        const next = { ...current };
                                        const key = `${row.id}:${day}`;
                                        const existing = next[key];
                                        if (existing) {
                                          const { status: _status, ...rest } = existing;
                                          next[key] = rest;
                                        }
                                        return next;
                                      });
                                      log(
                                        `${row.name}: manual attendance reset for ${displayDay(day)}.`,
                                      );
                                    },
                                  },
                                ]}
                              />
                            )}
                          </div>
                          {record.status && !["P", "A"].includes(record.status) && (
                            <small>
                              {
                                STAFF_ATTENDANCE_OPTIONS.find(
                                  (option) => option.code === record.status,
                                )?.label
                              }
                            </small>
                          )}
                          {record.overtime > 0 && <small>Overtime: {record.overtime} min</small>}
                          {!canMark && (
                            <small>
                              {row.active
                                ? day < row.added
                                  ? "Before joining"
                                  : "Future date"
                                : "Inactive"}
                            </small>
                          )}
                        </td>
                        <td>
                          <Button
                            type="button"
                            className="staff-time"
                            disabled={!canMark}
                            aria-label={`Edit times for ${row.name}`}
                            title="Edit same-day check in and check out"
                            onClick={() => setTimeStaff(row)}
                          >
                            <Clock3 size={13} />
                            {record.checkIn || "--:--"} — {record.checkOut || "--:--"}
                          </Button>
                        </td>
                        <td>
                          <span
                            className="staff-muted"
                            title="Staff app and location service are not connected"
                          >
                            Not available
                          </span>
                        </td>
                        <td>
                          <Button
                            type="button"
                            className="staff-link"
                            onClick={() => {
                              setCollecting(false);
                              setPaymentStaff(row);
                            }}
                          >
                            {balanceFor(row, payments, today) > 0 ? "Clear Dues" : "Make Payment"}
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {visible.length > 0 && (
                  <tfoot>
                    <tr>
                      <th>Total ({visible.length})</th>
                      <td>—</td>
                      <td>
                        {showBalance(
                          sumPaise(visible.map((row) => balanceFor(row, payments, day))),
                        )}
                      </td>
                      <td colSpan={4} />
                    </tr>
                  </tfoot>
                )}
              </table>
              {visible.length === 0 && (
                <div className="staff-empty">
                  <div className="staff-empty-icon">
                    <Users size={29} />
                  </div>
                  <h2>
                    {hasStaff ? "No staff match this filter" : "Start with your first staff member"}
                  </h2>
                  <p>
                    {hasStaff
                      ? "Choose another staff type to see your team."
                      : "Add a staff member and their salary details, then mark daily attendance and keep track of payments."}
                  </p>
                  {hasStaff ? (
                    <Button type="button" onClick={() => setFilter("All")}>
                      Show all staff
                    </Button>
                  ) : (
                    <>
                      <Button
                        type="button"
                        className="staff-primary"
                        onClick={() => setEditor("new")}
                      >
                        <Plus size={15} />
                        Add your first staff member
                      </Button>
                      <Link to="/app/manage-users">
                        Need to manage business access? Go to Manage Users
                      </Link>
                    </>
                  )}
                </div>
              )}
            </TableRegion>
            <p className="staff-balance-note">
              Balances include opening balances less preview payments. Salary accrual and last-month
              dues are not calculated.
            </p>
          </div>
        </>
      )}
      {editor && (
        <StaffEditor
          {...(editor !== "new" ? { initial: editor } : {})}
          onClose={() => setEditor(null)}
          onSave={(draft) => {
            const row: StaffRow = {
              ...draft,
              id: editor === "new" ? uuidv7() : editor.id,
              active: editor === "new" ? true : editor.active,
              added: editor === "new" ? today : editor.added,
            };
            setStaff((current) =>
              editor === "new"
                ? [...current, row]
                : current.map((value) => (value.id === row.id ? row : value)),
            );
            if (editor === "new") {
              setFilter("All");
              setDay(today);
              setPeriod("today");
            }
            log(
              `${draft.name}: ${editor === "new" ? "added to attendance" : "staff details updated"}.`,
            );
            return true;
          }}
        />
      )}
      {settingsOpen && (
        <StaffSettingsDialog
          initial={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={(draft) => {
            setSettings(draft);
            log("Attendance settings updated for this preview.");
            return true;
          }}
        />
      )}
      {timeStaff && (
        <StaffTimeDialog
          initial={readAttendance(timeStaff)}
          onClose={() => setTimeStaff(null)}
          onSave={(draft) => updateAttendance(timeStaff, draft)}
        />
      )}
      {overtimeStaff && (
        <StaffOvertimeDialog
          initial={{ minutes: readAttendance(overtimeStaff).overtime }}
          onClose={() => setOvertimeStaff(null)}
          onSave={(draft) => updateAttendance(overtimeStaff, { overtime: draft.minutes })}
        />
      )}
      {paymentStaff && (
        <StaffPaymentDialog
          firstDay={paymentStaff.added}
          today={today}
          name={paymentStaff.name}
          initial={{
            paymentType: collecting ? "Collection" : "Salary",
            date: today,
            amount:
              (collecting
                ? -balanceFor(paymentStaff, payments, today)
                : balanceFor(paymentStaff, payments, today)) > 0
                ? formatScaledInteger(Math.abs(balanceFor(paymentStaff, payments, today)), 2)
                : "",
            method: "Cash",
            remarks: "",
          }}
          onClose={() => setPaymentStaff(null)}
          onSave={(draft) => {
            if (draft.date < paymentStaff.added || draft.date > today) {
              setNotice("Payment date must be between the staff added date and today.");
              return false;
            }
            setPayments((current) => [
              ...current,
              { ...draft, id: uuidv7(), staffId: paymentStaff.id },
            ]);
            log(
              `${paymentStaff.name}: ${draft.paymentType.toLowerCase()} payment of ${formatINR(paise(draft.amount))} recorded in preview.`,
            );
            return true;
          }}
        />
      )}
      {selected && (
        <StaffDetail
          staff={staff.filter((row) => !deletedIds.includes(row.id))}
          selected={selected}
          today={today}
          balance={(row) => showBalance(balanceFor(row, payments, today))}
          read={readAttendance}
          mark={(row, date, patch) => {
            updateAttendance(row, patch, date);
          }}
          onSelect={setDetail}
          onBack={() => setDetail(null)}
          onAdd={() => setEditor("new")}
          onEdit={() => setEditor(selected)}
          onPayment={() => {
            setCollecting(false);
            setPaymentStaff(selected);
          }}
          onCollect={() => {
            setCollecting(true);
            setPaymentStaff(selected);
          }}
          onDelete={() => setDeleteStaff(selected)}
          onTime={(date) => {
            setDay(date);
            setTimeStaff(selected);
          }}
          onOvertime={(date) => {
            setDay(date);
            setOvertimeStaff(selected);
          }}
          payments={payments}
          pending={staffLifecycleAction.pending}
          onToggle={() => {
            void staffLifecycleAction.run(() => {
              setStaff((current) =>
                current.map((row) =>
                  row.id === selected.id ? { ...row, active: !selected.active } : row,
                ),
              );
              setDetail(null);
              return true;
            }, selected);
          }}
        />
      )}
      {deleteStaff && (
        <ConfirmationDialog
          title="Delete staff?"
          description={`Remove ${deleteStaff.name} from this session preview? Attendance and payment history remain retained internally; business access is unchanged.`}
          confirmLabel="Delete staff"
          pending={staffLifecycleAction.pending}
          onClose={() => {
            if (!staffLifecycleAction.pending) setDeleteStaff(null);
          }}
          onConfirm={() => {
            void staffLifecycleAction.run(() => {
              setDeletedIds((current) => [...current, deleteStaff.id]);
              setDeleteStaff(null);
              setDetail(null);
              return true;
            }, deleteStaff);
          }}
        />
      )}
    </section>
  );
}
