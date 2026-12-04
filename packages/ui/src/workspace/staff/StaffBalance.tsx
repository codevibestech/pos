import { formatINR } from "@pos/domain";

export function StaffBalance({ balancePaise }: { balancePaise: number | null }) {
  if (balancePaise === null) return <span title="Payroll balances are unavailable">—</span>;

  return (
    <span className="staff-balance">
      {formatINR(Math.abs(balancePaise))}
      {balancePaise !== 0 && <small>{balancePaise > 0 ? "To pay" : "To receive"}</small>}
    </span>
  );
}
