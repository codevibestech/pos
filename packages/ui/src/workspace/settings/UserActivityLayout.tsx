import { useRef, useState, type ReactNode } from "react";
import { ArrowDownUp, CalendarDays } from "lucide-react";
import { calendarDaySchema } from "@pos/contracts";
import { Button } from "../../components/Button.tsx";
import { FormInput } from "../../components/FormControls.tsx";
import { Modal } from "../../components/Modal.tsx";
import { WorkspaceFilterSelect } from "../../components/WorkspaceFilters.tsx";
import { WorkspaceForm } from "../../components/WorkspaceForm.tsx";
import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { activityDateOptions, activityToday, type ActivityDateRange } from "./activityDates.ts";

export const TRANSACTION_FILTERS = [
  { id: "all", label: "All Transactions" },
  { id: "edited-old", label: "Edited Old Transaction", description: "Transactions edited 1 day after they were created" },
  { id: "edited", label: "Edited Any Transaction" },
  { id: "deleted", label: "Deleted Transaction" },
  { id: "created", label: "Created Transaction" },
] as const;

export function ActivityPeriodPicker({ range, onChange }: { range: ActivityDateRange; onChange: (range: ActivityDateRange) => void }) {
  const [customOpen, setCustomOpen] = useState(false);
  return (
    <>
      <div className="manage-users-period">
        <CalendarDays size={16} aria-hidden="true" />
        <WorkspaceFilterSelect label="Filter activities by date" value={range.period} options={activityDateOptions}
          wrapLabel={false} onChange={(period) => {
            if (period === "Custom") setCustomOpen(true);
            else onChange({ ...range, period });
          }} />
        {range.period === "Custom" && <Button type="button" className="manage-users-page-button"
          onClick={() => setCustomOpen(true)}>Edit dates</Button>}
      </div>
      {customOpen && <ActivityDateDialog range={range} onClose={() => setCustomOpen(false)} onApply={(from, to) => {
        onChange({ period: "Custom", from, to });
        setCustomOpen(false);
      }} />}
    </>
  );
}

function ActivityDateDialog({ range, onClose, onApply }: {
  range: ActivityDateRange;
  onClose: () => void;
  onApply: (from: string, to: string) => void;
}) {
  const today = activityToday();
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [submitted, setSubmitted] = useState(false);
  const start = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLInputElement>(null);
  const invalidStart = !calendarDaySchema.safeParse(from).success || from > today;
  const invalidEnd = !calendarDaySchema.safeParse(to).success || to < from || to > today;
  const shownStartError = submitted && invalidStart;
  const shownEndError = submitted && invalidEnd;
  return (
    <Modal title="Custom Date Range" className="add-user-dialog" onClose={onClose}>
      <WorkspaceForm className="add-user-form add-user-form--compact" onSubmit={() => {
        setSubmitted(true);
        if (invalidStart || invalidEnd) {
          (invalidStart ? start : end).current?.focus();
          return;
        }
        onApply(from, to);
      }}>
        <div className="add-user-fields">
          <label>
            <span className="outlined-field-caption">Start Date</span>
            <FormInput ref={start} aria-label="Start Date" type="date" value={from} max={today} aria-invalid={shownStartError}
              aria-describedby={shownStartError ? "activity-start-error" : undefined}
              onChange={(event) => setFrom(event.target.value)} />
            {shownStartError && <small id="activity-start-error" className="add-user-error">Enter a valid start date up to today.</small>}
          </label>
          <label>
            <span className="outlined-field-caption">End Date</span>
            <FormInput ref={end} aria-label="End Date" type="date" value={to} min={invalidStart ? undefined : from} max={today}
              aria-invalid={shownEndError} aria-describedby={shownEndError ? "activity-end-error" : undefined}
              onChange={(event) => setTo(event.target.value)} />
            {shownEndError && <small id="activity-end-error" className="add-user-error">Enter a valid end date on or after the start date and up to today.</small>}
          </label>
        </div>
        <footer className="add-user-footer">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button type="submit">OK</Button>
        </footer>
      </WorkspaceForm>
    </Modal>
  );
}

export function UserActivityTable({ children, ascending, onSort, live, afterTable }: {
  children: ReactNode;
  ascending: boolean;
  onSort: () => void;
  live?: boolean;
  afterTable?: ReactNode;
}) {
  return (
    <WorkspaceTable
      className="manage-users-table-wrap"
      label="User activities table, scroll horizontally for more columns"
      tableClassName="manage-users-table manage-activity-table"
      caption={live ? "User management activity" : "Sample user activities"}
      afterTable={afterTable}
      header={<tr>
        <th scope="col" aria-sort={ascending ? "ascending" : "descending"}>
          <Button type="button" onClick={onSort} title={live ? "Sort activities on this page" : undefined}>
            Time of Activity <ArrowDownUp size={14} />
          </Button>
        </th>
        <th scope="col">Activity</th>
        <th scope="col">{live ? "Details" : "Transaction Details"}</th>
        <th scope="col">Performed By</th>
      </tr>}
    >{children}</WorkspaceTable>
  );
}
