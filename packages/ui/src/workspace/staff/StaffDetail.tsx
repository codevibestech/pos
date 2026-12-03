import { Button } from "../../components/Button.tsx";
import { useCallback, useMemo, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  STAFF_ATTENDANCE_OPTIONS,
  type StaffPreviewDraft,
  type StaffAttendanceCode,
  type StaffTimePreview,
  type StaffPaymentPreview,
} from "@pos/contracts";
import { formatINR, parseExactScaledDecimal, sumPaise } from "@pos/domain";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { PopoverPanel } from "../../components/PopoverPanel.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { useDropdownPopover } from "../../hooks/useDropdownPopover.ts";
import { useUIAction } from "../../hooks/useUIAction.ts";
import { FormInput, FormSelect } from "../../components/FormControls.tsx";

type Row = StaffPreviewDraft & { id: string; active: boolean; added: string };
type Record = StaffTimePreview & { status?: StaffAttendanceCode; overtime: number };
export function StaffDetail({
  staff,
  selected,
  today,
  balance,
  read,
  mark,
  onSelect,
  onBack,
  onAdd,
  onEdit,
  onPayment,
  onCollect,
  onDelete,
  onTime,
  onOvertime,
  onToggle,
  pending,
  payments,
}: {
  staff: Row[];
  selected: Row;
  today: string;
  balance: (row: Row) => React.ReactNode;
  read: (row: Row, date: string) => Record;
  mark: (row: Row, date: string, patch: Partial<Record>) => void;
  onSelect: (id: string) => void;
  onBack: () => void;
  onAdd: () => void;
  onEdit: () => void;
  onPayment: () => void;
  onCollect: () => void;
  onDelete: () => void;
  onTime: (date: string) => void;
  onOvertime: (date: string) => void;
  onToggle: () => void;
  pending: boolean;
  payments: (StaffPaymentPreview & { id: string; staffId: string })[];
}) {
  const [tab, setTab] = useState("Attendance");
  const [transactionRange, setTransactionRange] = useState("365");
  const [transactionType, setTransactionType] = useState("All");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState(today);
  const [earningsOpen, setEarningsOpen] = useState(true);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [downloadMonth, setDownloadMonth] = useState(today.slice(0, 7));
  const downloadAction = useUIAction();
  const downloadIntent = useMemo(() => ({}), [downloadMonth, selected.id, downloadOpen]);
  const closeDownload = useCallback(() => setDownloadOpen(false), []);
  const popover = useDropdownPopover(downloadOpen, closeDownload, 200, 280);
  const download = () => {
    void downloadAction.run(() => {
      const [exportYear, exportMonth] = downloadMonth.split("-").map(Number) as [number, number];
      const rows = [
        ["Date", "Attendance", "Check In", "Check Out", "Overtime minutes"],
        ...Array.from({ length: new Date(exportYear, exportMonth, 0).getDate() }, (_, index) => {
          const date = `${downloadMonth}-${String(index + 1).padStart(2, "0")}`;
          const value = read(selected, date);
          return [date, value.status ?? "", value.checkIn, value.checkOut, String(value.overtime)];
        }),
      ];
      const blob = new Blob(
        [
          "\uFEFF" +
            rows
              .map((row) => row.map((value) => `"${value.replaceAll('"', '""')}"`).join(","))
              .join("\r\n"),
        ],
        { type: "text/csv;charset=utf-8" },
      );
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `staff-attendance-${selected.id}-${downloadMonth}.csv`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      closeDownload();
      return true;
    }, downloadIntent);
  };
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const title = new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  const days = Array.from(
    { length: new Date(year, monthNumber, 0).getDate() },
    (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`,
  ).reverse();
  const changeMonth = (offset: number) => {
    const date = new Date(year, monthNumber - 1 + offset, 1);
    setMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  };
  const history = payments.filter((payment) => payment.staffId === selected.id);
  const rangeDate = new Date(`${today}T12:00:00Z`);
  rangeDate.setUTCDate(rangeDate.getUTCDate() - Number(transactionRange === "30" ? 29 : 364));
  const startDate =
    transactionRange === "all"
      ? ""
      : transactionRange === "month"
        ? today.slice(0, 7) + "-01"
        : transactionRange === "custom"
          ? fromDate
          : rangeDate.toISOString().slice(0, 10);
  const endDate = transactionRange === "custom" ? toDate : today;
  const invalidRange =
    transactionRange === "custom" && (!fromDate || !toDate || fromDate > toDate || toDate > today);
  const filteredHistory = invalidRange
    ? []
    : history
        .filter(
          (payment) =>
            payment.date >= startDate &&
            payment.date <= endDate &&
            (transactionType === "All" || payment.paymentType === transactionType),
        )
        .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="staff-detail" aria-label="Staff details">
      <aside className="staff-detail-list">
        <header>
          <h2>Staff</h2>
          <Button type="button" onClick={onAdd}>
            + Add Staff
          </Button>
        </header>
        {staff.map((row) => (
          <Button
            type="button"
            key={row.id}
            aria-current={row.id === selected.id ? "true" : undefined}
            onClick={() => onSelect(row.id)}
          >
            <span>
              {row.name}
              {!row.active && " · Inactive"}
            </span>
            <strong>{balance(row)}</strong>
          </Button>
        ))}
      </aside>
      <div className="staff-detail-main">
        <header className="staff-detail-header">
          <Button
            type="button"
            aria-label="Back to staff attendance"
            title="Back to staff attendance"
            onClick={onBack}
          >
            <ArrowLeft size={20} />
          </Button>
          <h1>{selected.name}</h1>
          <div className="staff-detail-header-actions">
            <div className="staff-payment-split">
              <Button type="button" className="staff-primary" onClick={onPayment}>
                Make Payment
              </Button>
              <ActionMenu
                label="Payment options"
                trigger={<ChevronDown size={16} />}
                triggerClassName="staff-primary staff-payment-chevron"
                actions={[{ label: "Collect Payment", onClick: onCollect }]}
              />
            </div>
            <Button type="button" onClick={onEdit}>
              <Pencil size={14} />
              Edit
            </Button>
            <div ref={popover.rootRef} className="staff-download">
              <div ref={popover.anchorRef}>
                <Button
                  type="button"
                  aria-label="Download attendance"
                  title="Download attendance CSV"
                  aria-expanded={downloadOpen}
                  onClick={() => setDownloadOpen((current) => !current)}
                >
                  <Download size={17} />
                </Button>
              </div>
              {downloadOpen && (
                <PopoverPanel
                  ref={popover.menuRef}
                  className="staff-download-popover"
                  style={{ ...popover.position, overflowY: undefined }}
                >
                  <label>
                    Attendance month
                    <FormInput
                      aria-label="Download month"
                      type="month"
                      value={downloadMonth}
                      max={today.slice(0, 7)}
                      onChange={(event) => {
                        if (event.target.value && event.target.value <= today.slice(0, 7))
                          setDownloadMonth(event.target.value);
                      }}
                    />
                  </label>
                  <p>Download this staff member’s attendance as CSV. Session preview only.</p>
                  <footer>
                    <Button type="button" onClick={closeDownload}>
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      className="staff-primary"
                      disabled={downloadAction.pending}
                      onClick={download}
                    >
                      Download
                    </Button>
                  </footer>
                </PopoverPanel>
              )}
            </div>
            <ActionMenu
              label="Staff actions"
              pending={pending}
              actions={[
                {
                  label: selected.active ? "Deactivate staff" : "Reactivate staff",
                  onClick: onToggle,
                },
                {
                  label: "Delete staff",
                  onClick: onDelete,
                  danger: true,
                  icon: <Trash2 size={14} />,
                },
              ]}
            />
          </div>
        </header>
        <nav className="staff-detail-tabs" aria-label="Staff detail tabs">
          {["Attendance", "Payroll", "Transactions", "Details"].map((value) => (
            <Button
              type="button"
              key={value}
              aria-current={tab === value ? "page" : undefined}
              onClick={() => setTab(value)}
            >
              {value}
            </Button>
          ))}
        </nav>
        {tab === "Attendance" ? (
          <div className="staff-detail-content">
            <div className="staff-month">
              <h2>{title}</h2>
              <div>
                <Button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}>
                  <ChevronLeft size={16} />
                </Button>
                <span>{title}</span>
                <Button
                  type="button"
                  aria-label="Next month"
                  disabled={month >= today.slice(0, 7)}
                  onClick={() => changeMonth(1)}
                >
                  <ChevronRight size={16} />
                </Button>
              </div>
            </div>
            <div className="staff-summary">
              {STAFF_ATTENDANCE_OPTIONS.map((option) => (
                <div className={`staff-stat staff-status-${option.code}`} key={option.code}>
                  <span>
                    {option.label} ({option.code})
                  </span>
                  <strong>
                    {days.filter((date) => read(selected, date).status === option.code).length}
                  </strong>
                </div>
              ))}
            </div>
            <TableRegion
              className="staff-table-region"
              role="region"
              aria-label="Monthly staff attendance"
              tabIndex={0}
            >
              <table className="staff-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Attendance</th>
                    <th>Check In</th>
                    <th>Check Out</th>
                  </tr>
                </thead>
                <tbody>
                  {days.map((date) => {
                    const value = read(selected, date);
                    const enabled = selected.active && date >= selected.added && date <= today;
                    return (
                      <tr key={date}>
                        <td>
                          {new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </td>
                        <td>
                          <div className="staff-attendance-actions">
                            {(["P", "A"] as const).map((code) => (
                              <Button
                                type="button"
                                key={code}
                                disabled={!enabled}
                                aria-label={`${code === "P" ? "Present" : "Absent"} on ${date}`}
                                aria-pressed={value.status === code}
                                className={
                                  value.status === code ? `selected staff-status-${code}` : ""
                                }
                                onClick={() => mark(selected, date, { status: code })}
                              >
                                {code}
                              </Button>
                            ))}
                            {enabled && (
                              <ActionMenu
                                label={`Attendance options on ${date}`}
                                actions={[
                                  ...STAFF_ATTENDANCE_OPTIONS.filter(
                                    (option) => !["P", "A"].includes(option.code),
                                  ).map((option) => ({
                                    label: option.label,
                                    onClick: () => mark(selected, date, { status: option.code }),
                                  })),
                                  { label: "Add Overtime", onClick: () => onOvertime(date) },
                                ]}
                              />
                            )}
                            {value.status && !["P", "A"].includes(value.status) && (
                              <span>{value.status}</span>
                            )}
                          </div>
                          {value.overtime > 0 && <small>{value.overtime} min overtime</small>}
                        </td>
                        <td>
                          <Button
                            type="button"
                            className="staff-time"
                            disabled={!enabled}
                            aria-label={`Check in on ${date}`}
                            onClick={() => onTime(date)}
                          >
                            {value.checkIn || "—"}
                            <Pencil size={12} />
                          </Button>
                        </td>
                        <td>
                          <Button
                            type="button"
                            className="staff-time"
                            disabled={!enabled}
                            aria-label={`Check out on ${date}`}
                            onClick={() => onTime(date)}
                          >
                            {value.checkOut || "—"}
                            <Pencil size={12} />
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableRegion>
          </div>
        ) : (
          <div className="staff-detail-content staff-detail-scroll">
            {tab === "Details" && (
              <div className="staff-info-grid">
                <section className="staff-info-card">
                  <h2>Staff details</h2>
                  <dl className="staff-detail-fields">
                    {Object.entries({
                      "Staff Name": selected.name,
                      "Mobile Number": selected.phone,
                      Role: selected.staffType,
                      Status: selected.active ? "Active" : "Inactive",
                    }).map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <section className="staff-info-card">
                  <h2>Salary Detail</h2>
                  <dl className="staff-detail-fields">
                    <div>
                      <dt>Salary</dt>
                      <dd>{formatINR(parseExactScaledDecimal(selected.salary, 2) ?? 0)}</dd>
                    </div>
                    <div>
                      <dt>Salary Type</dt>
                      <dd>{selected.payout}</dd>
                    </div>
                    <div>
                      <dt>Salary Cycle</dt>
                      <dd>
                        {selected.payout === "Monthly"
                          ? `Date ${selected.cycle} of every month`
                          : "Daily"}
                      </dd>
                    </div>
                    <div>
                      <dt>Opening Balance</dt>
                      <dd>
                        {formatINR(parseExactScaledDecimal(selected.opening, 2) ?? 0)} ·{" "}
                        {selected.direction}
                      </dd>
                    </div>
                  </dl>
                </section>
                <section className="staff-info-card">
                  <h2>Staff App Access</h2>
                  <dl className="staff-detail-fields">
                    <div>
                      <dt>Attendance and Payroll</dt>
                      <dd>
                        <span className="staff-access-badge">Not connected</span>
                      </dd>
                    </div>
                    <div>
                      <dt>Order-taking</dt>
                      <dd>
                        <span className="staff-access-badge">Not connected</span>
                      </dd>
                    </div>
                  </dl>
                  <p className="staff-muted">
                    Staff app access is separate from this preview. Adding staff does not grant
                    business access.
                  </p>
                </section>
              </div>
            )}
            {tab === "Payroll" && (
              <>
                <div className="staff-month">
                  <h2>{title}</h2>
                  <div>
                    <Button
                      type="button"
                      aria-label="Previous payroll month"
                      onClick={() => changeMonth(-1)}
                    >
                      <ChevronLeft size={16} />
                    </Button>
                    <span>{title}</span>
                    <Button
                      type="button"
                      aria-label="Next payroll month"
                      disabled={month >= today.slice(0, 7)}
                      onClick={() => changeMonth(1)}
                    >
                      <ChevronRight size={16} />
                    </Button>
                  </div>
                </div>
                <div className="staff-payroll-panel">
                  <div className="staff-payroll-totals">
                    <div>
                      <span>Current preview balance:</span>
                      <strong>{balance(selected)}</strong>
                    </div>
                    <div>
                      <span>Last month (due)</span>
                      <strong title="Requires payroll integration">—</strong>
                    </div>
                    <div>
                      <span>Loan</span>
                      <strong title="Loan accounting is not connected">—</strong>
                    </div>
                  </div>
                  <div className="staff-payroll-period">
                    {title} · {month}-01 – {days[0]}
                  </div>
                  <Button
                    type="button"
                    className="staff-payroll-row"
                    aria-expanded={earningsOpen}
                    onClick={() => setEarningsOpen((current) => !current)}
                  >
                    <strong>Earnings</strong>
                    <span>
                      Not calculated <ChevronDown size={14} />
                    </span>
                  </Button>
                  {earningsOpen && (
                    <div>
                      {STAFF_ATTENDANCE_OPTIONS.map((option) => (
                        <div className="staff-payroll-row staff-payroll-line" key={option.code}>
                          <span>
                            {option.label} (
                            {
                              days.filter((date) => read(selected, date).status === option.code)
                                .length
                            }{" "}
                            days)
                          </span>
                          <span title="Attendance-based salary calculation is not connected">
                            —
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="staff-payroll-row staff-payroll-period">
                    <strong>Payments (outgoing)</strong>
                    <strong>
                      {formatINR(
                        sumPaise(
                          history
                            .filter(
                              (payment) =>
                                payment.date.startsWith(month) &&
                                payment.paymentType !== "Collection",
                            )
                            .map((payment) => parseExactScaledDecimal(payment.amount, 2) ?? 0),
                        ),
                      )}
                    </strong>
                  </div>
                  <div className="staff-payroll-row">
                    <strong>Collections</strong>
                    <strong>
                      {formatINR(
                        sumPaise(
                          history
                            .filter(
                              (payment) =>
                                payment.date.startsWith(month) &&
                                payment.paymentType === "Collection",
                            )
                            .map((payment) => parseExactScaledDecimal(payment.amount, 2) ?? 0),
                        ),
                      )}
                    </strong>
                  </div>
                  <div className="staff-payroll-row">
                    <strong>Previous month balance</strong>
                    <span title="Payroll accrual is not connected">—</span>
                  </div>
                </div>
                <p className="staff-muted">
                  {selected.payout} salary:{" "}
                  {formatINR(parseExactScaledDecimal(selected.salary, 2) ?? 0)}. Salary accrual,
                  last-month dues, deductions and payslips require payroll integration. Attendance
                  marks do not calculate salary in this session preview.
                </p>
              </>
            )}
            {tab === "Transactions" && (
              <>
                <h2>Payment history</h2>
                <div className="staff-transaction-filters">
                  <label>
                    <span className="sr-only">Transaction date range</span>
                    <FormSelect
                      aria-label="Transaction date range"
                      value={transactionRange}
                      onChange={(event) => setTransactionRange(event.target.value)}
                    >
                      <option value="365">Last 365 Days</option>
                      <option value="30">Last 30 Days</option>
                      <option value="month">This Month</option>
                      <option value="all">All Dates</option>
                      <option value="custom">Custom Range</option>
                    </FormSelect>
                  </label>
                  <label>
                    <span className="sr-only">Transaction type</span>
                    <FormSelect
                      aria-label="Transaction type"
                      value={transactionType}
                      onChange={(event) => setTransactionType(event.target.value)}
                    >
                      {["All", "Salary", "Advance", "Collection"].map((value) => (
                        <option key={value} value={value}>
                          {value === "All" ? "All Types" : value}
                        </option>
                      ))}
                    </FormSelect>
                  </label>
                  {transactionRange === "custom" && (
                    <>
                      <label>
                        From
                        <FormInput
                          aria-label="Transactions from date"
                          type="date"
                          max={toDate || today}
                          value={fromDate}
                          onChange={(event) => setFromDate(event.target.value)}
                        />
                      </label>
                      <label>
                        To
                        <FormInput
                          aria-label="Transactions to date"
                          type="date"
                          min={fromDate}
                          max={today}
                          value={toDate}
                          onChange={(event) => setToDate(event.target.value)}
                        />
                      </label>
                    </>
                  )}
                </div>
                {invalidRange && (
                  <p role="alert">Choose a valid date range ending on or before today.</p>
                )}
                {filteredHistory.length ? (
                  <TableRegion className="staff-table-region">
                    <table className="staff-table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Type</th>
                          <th>Amount</th>
                          <th>Method</th>
                          <th>Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredHistory.map((payment) => (
                          <tr key={payment.id}>
                            <td>{payment.date}</td>
                            <td>{payment.paymentType}</td>
                            <td>{formatINR(parseExactScaledDecimal(payment.amount, 2) ?? 0)}</td>
                            <td>{payment.method}</td>
                            <td>{payment.remarks || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableRegion>
                ) : (
                  <p className="staff-muted">
                    There are no payments for {selected.name} in the selected date range.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
