import { WorkspaceHeader } from "../../components/WorkspaceHeader.tsx";
import { WorkspaceDirectoryLayout } from "../../components/WorkspaceDirectory.tsx";
import { useId, useState } from "react";
import { ChevronDown, Pencil, Trash2 } from "lucide-react";
import type { StaffAttendanceCode } from "@pos/contracts";
import { ActionMenu } from "../../components/ActionMenu.tsx";
import { Button } from "../../components/Button.tsx";
import { WorkspaceBackButton } from "../../components/WorkspaceBackButton.tsx";
import { WorkspaceTabGroup, WorkspaceTabPanel } from "../../components/WorkspaceTabs.tsx";
import { StaffAttendanceDownload } from "./StaffAttendanceDownload.tsx";
import { StaffDetailSidebar } from "./StaffDetailSidebar.tsx";
import { StaffMonthlyAttendance } from "./StaffMonthlyAttendance.tsx";
import { StaffPayrollPanel } from "./StaffPayrollPanel.tsx";
import { StaffProfilePanel } from "./StaffProfilePanel.tsx";
import { StaffTransactionsPanel, type StaffTransactionFilter } from "./StaffTransactionsPanel.tsx";
import { staffMonthDays, type Payment, type SavedDay, type StaffDayView, type StaffRow } from "./staffAttendanceModel.ts";

const detailTabs = ["Attendance", "Payroll", "Transactions", "Details"] as const;
const detailTabOptions = detailTabs.map((tab) => ({ id: tab, label: tab }));

export function StaffDetail({
  staff,
  selected,
  today,
  month,
  onMonthChange,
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
  marksPending,
  payments,
  live,
}: {
  staff: StaffRow[];
  selected: StaffRow;
  today: string;
  month: string;
  onMonthChange: (month: string) => void;
  balance: (row: StaffRow) => number | null;
  read: (row: StaffRow, date: string) => StaffDayView;
  mark: (row: StaffRow, date: string, patch: Partial<StaffDayView>) => void;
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
  marksPending: boolean;
  payments: Payment[];
  live?: {
    ready: boolean;
    monthPending: boolean;
    monthError: boolean;
    retryMonth: () => void;
    manualCount: (code: StaffAttendanceCode) => number | "—";
    loadExport: (month: string) => Promise<SavedDay[]>;
    loadMore?: () => void;
    loadingMore?: boolean;
  };
}) {
  const tabsId = useId();
  const [tab, setTab] = useState<(typeof detailTabs)[number]>("Attendance");
  const [transactionFilter, setTransactionFilter] = useState<StaffTransactionFilter>({
    range: "365", type: "All", from: "", to: today,
  });
  const [earningsOpen, setEarningsOpen] = useState(true);
  const [year, monthNumber] = month.split("-").map(Number) as [number, number];
  const title = new Date(year, monthNumber - 1, 1).toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
  });
  const days = staffMonthDays(month).reverse();
  const changeMonth = (offset: number) => {
    const date = new Date(year, monthNumber - 1 + offset, 1);
    onMonthChange(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`);
  };
  const count = (code: StaffAttendanceCode) =>
    live ? live.manualCount(code) : days.filter((date) => read(selected, date).status === code).length;
  const monthPicker = { title, onMove: changeMonth, canAdvance: month < today.slice(0, 7) };
  const history = payments.filter((payment) => payment.staffId === selected.id);
  return (
    <WorkspaceDirectoryLayout className="staff-detail" contentLabel="Staff details" sidebar={
      <StaffDetailSidebar
        staff={staff}
        selectedId={selected.id}
        balance={balance}
        onSelect={onSelect}
        onAdd={onAdd}
        pagination={live?.loadMore ? { load: live.loadMore, pending: live.loadingMore ?? false } : undefined}
      />
    }>
      <WorkspaceHeader
        className="staff-detail-header"
        titleId="staff-title"
        title={selected.name}
        leading={<WorkspaceBackButton
          label="Back to staff attendance"
          title="Back to staff attendance"
          onBack={onBack}
        />}
        actionsClassName="staff-detail-header-actions"
        actions={<>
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
          <Button type="button" disabled={live?.ready === false} onClick={onEdit}>
            <Pencil size={14} />
            Edit
          </Button>
          <StaffAttendanceDownload
            staffId={selected.id}
            today={today}
            readPreviewDay={(date) => read(selected, date)}
            loadSaved={live?.loadExport}
          />
          <ActionMenu
            label="Staff actions"
            pending={pending || live?.ready === false}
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
        </>}
      />
      <WorkspaceTabGroup
        id={tabsId}
        className="staff-detail-tabs"
        label="Staff detail tabs"
        options={detailTabOptions}
        value={tab}
        onChange={setTab}
      />
      <WorkspaceTabPanel
        groupId={tabsId}
        tab={tab}
        className={tab === "Attendance" ? "staff-detail-content" : "staff-detail-content staff-detail-scroll"}
      >
        {tab === "Attendance" && (
          <StaffMonthlyAttendance
            days={days}
            monthPicker={monthPicker}
            count={count}
            readDay={(date) => read(selected, date)}
            canEditDay={(date) => selected.active && date >= selected.added && date <= today}
            ready={live?.ready !== false}
            marksPending={marksPending}
            status={live && { pending: live.monthPending, error: live.monthError, retry: live.retryMonth }}
            onMark={(date, code) => mark(selected, date, { status: code })}
            onTime={onTime}
            onOvertime={onOvertime}
          />
        )}
        {tab === "Details" && <StaffProfilePanel staff={selected} />}
        {tab === "Payroll" && (
          <StaffPayrollPanel
            staff={selected}
            month={month}
            lastDay={days[0]}
            monthPicker={monthPicker}
            live={Boolean(live)}
            balancePaise={balance(selected)}
            history={history}
            count={count}
            earningsOpen={earningsOpen}
            onToggleEarnings={() => setEarningsOpen((current) => !current)}
          />
        )}
        {tab === "Transactions" && (
          <StaffTransactionsPanel
            today={today}
            staffName={selected.name}
            history={history}
            live={Boolean(live)}
            filter={transactionFilter}
            onFilterChange={setTransactionFilter}
          />
        )}
      </WorkspaceTabPanel>
    </WorkspaceDirectoryLayout>
  );
}
