import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../../components/Button.tsx";

export function StaffMonthPicker({ title, canAdvance, onMove, payroll = false }: {
  title: string;
  canAdvance: boolean;
  onMove: (offset: number) => void;
  payroll?: boolean;
}) {
  const label = payroll ? "payroll month" : "month";
  return (
    <div className="staff-month">
      <h2>{title}</h2>
      <div>
        <Button type="button" aria-label={`Previous ${label}`} onClick={() => onMove(-1)}>
          <ChevronLeft size={16} />
        </Button>
        <span>{title}</span>
        <Button type="button" aria-label={`Next ${label}`} disabled={!canAdvance} onClick={() => onMove(1)}>
          <ChevronRight size={16} />
        </Button>
      </div>
    </div>
  );
}
