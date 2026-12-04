import type { ComponentProps } from "react";
import { STAFF_ATTENDANCE_OPTIONS, type StaffAttendanceCode } from "@pos/contracts";
import { formatINR, sumPaise } from "@pos/domain";
import { ChevronDown } from "lucide-react";
import { Button } from "../../components/Button.tsx";
import { StaffBalance } from "./StaffBalance.tsx";
import { StaffMonthPicker } from "./StaffMonthPicker.tsx";
import { parseStaffPaise, type Payment, type StaffRow } from "./staffAttendanceModel.ts";

export function StaffPayrollPanel({
  staff, month, lastDay, monthPicker, live, balancePaise, history, count,
  earningsOpen, onToggleEarnings,
}: {
  staff: StaffRow;
  month: string;
  lastDay: string | undefined;
  monthPicker: ComponentProps<typeof StaffMonthPicker>;
  live: boolean;
  balancePaise: number | null;
  history: readonly Payment[];
  count: (code: StaffAttendanceCode) => number | "—";
  earningsOpen: boolean;
  onToggleEarnings: () => void;
}) {
  const { title } = monthPicker;
  const needsPay = staff.member?.pay === null;
  const monthPayments = history.filter((payment) => payment.date.startsWith(month));
  function paymentSum(collection: boolean) {
    if (live) return "—";
    const amounts = monthPayments
      .filter((payment) => (payment.paymentType === "Collection") === collection)
      .map((payment) => parseStaffPaise(payment.amount));
    return formatINR(sumPaise(amounts));
  }

  return (
    <>
      <StaffMonthPicker {...monthPicker} payroll />
      <div className="staff-payroll-panel">
        <div className="staff-payroll-totals">
          <div>
            <span>{live ? "Current balance:" : "Current preview balance:"}</span>
            <strong><StaffBalance balancePaise={balancePaise} /></strong>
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
          {title} · {month}-01 – {lastDay}
        </div>
        <Button
          type="button"
          className="staff-payroll-row"
          aria-expanded={earningsOpen}
          onClick={() => onToggleEarnings()}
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
                  {option.label} ({count(option.code)} days)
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
            {paymentSum(false)}
          </strong>
        </div>
        <div className="staff-payroll-row">
          <strong>Collections</strong>
          <strong>
            {paymentSum(true)}
          </strong>
        </div>
        <div className="staff-payroll-row">
          <strong>Previous month balance</strong>
          <span title="Payroll accrual is not connected">—</span>
        </div>
      </div>
      <p className="staff-muted">
        {needsPay ? "Salary setup is pending. " : `${staff.payout} salary: ${formatINR(parseStaffPaise(staff.salary))}. `}
        Salary accrual, last-month dues, deductions and payslips require payroll integration.
      </p>
    </>
  );
}
