import type { ReactNode } from "react";
import { WorkspaceDetailCard } from "../../components/WorkspaceDetailCard.tsx";
import { formatINR } from "@pos/domain";
import { parseStaffPaise, type StaffRow } from "./staffAttendanceModel.ts";

function StaffInfoCard({ title, fields, children }: {
  title: string;
  fields: Record<string, ReactNode>;
  children?: ReactNode;
}) {
  return (
    <WorkspaceDetailCard className="staff-info-card" title={title}>
      <dl className="staff-detail-fields">
        {Object.entries(fields).map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {children}
    </WorkspaceDetailCard>
  );
}

export function StaffProfilePanel({ staff }: { staff: StaffRow }) {
  const hasPay = staff.member?.pay !== null;
  const cycle = staff.payout === "Monthly" ? `Date ${staff.cycle} of every month` : "Daily";
  const appAccess = <span className="staff-access-badge">Not connected</span>;
  return (
    <div className="staff-info-grid">
      <StaffInfoCard title="Staff details" fields={{
        "Staff Name": staff.name,
        "Mobile Number": staff.phone,
        Role: staff.staffType,
        Status: staff.active ? "Active" : "Inactive",
      }} />
      <StaffInfoCard title="Salary Detail" fields={{
        Salary: hasPay ? formatINR(parseStaffPaise(staff.salary)) : "—",
        "Salary Type": hasPay ? staff.payout : "—",
        "Salary Cycle": hasPay ? cycle : "—",
        "Opening Balance": hasPay ? `${formatINR(parseStaffPaise(staff.opening))} · ${staff.direction}` : "—",
      }} />
      <StaffInfoCard title="Staff App Access" fields={{
        "Attendance and Payroll": appAccess,
        "Order-taking": appAccess,
      }}>
        <p className="staff-muted">
          Staff app access is separate from this preview. Adding staff does not grant business access.
        </p>
      </StaffInfoCard>
    </div>
  );
}
