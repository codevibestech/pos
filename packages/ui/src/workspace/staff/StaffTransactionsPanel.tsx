import { WorkspaceTable } from "../../components/WorkspaceTable.tsx";
import { formatINR } from "@pos/domain";
import { staffPaymentPreviewSchema } from "@pos/contracts";
import { WorkspaceFilterSection, WorkspaceFilterSelect } from "../../components/WorkspaceFilters.tsx";
import { DateRangeFilter } from "../DateRangeFilter.tsx";
import { TableRegion } from "../../components/TableRegion.tsx";
import { parseStaffPaise, type Payment } from "./staffAttendanceModel.ts";

const transactionDates = [
  { value: "365", label: "Last 365 Days" },
  { value: "30", label: "Last 30 Days" },
  { value: "month", label: "This Month" },
  { value: "all", label: "All Dates" },
  { value: "custom", label: "Custom Range" },
];
const transactionTypes = [
  { value: "All", label: "All Types" },
  ...staffPaymentPreviewSchema.shape.paymentType.options.map((type) => ({ value: type, label: type })),
];

export type StaffTransactionFilter = {
  range: string;
  type: string;
  from: string;
  to: string;
};

export function StaffTransactionsPanel({ today, staffName, history, live, filter, onFilterChange }: {
  today: string;
  staffName: string;
  history: readonly Payment[];
  live: boolean;
  filter: StaffTransactionFilter;
  onFilterChange: (filter: StaffTransactionFilter) => void;
}) {
  const { range: transactionRange, type: transactionType, from: fromDate, to: toDate } = filter;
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
    <>
      <h2>Payment history</h2>
      <WorkspaceFilterSection label="Staff transaction filters" className="staff-transaction-filters">
        <DateRangeFilter
          label="Transaction date range"
          fromLabel="Transactions from date"
          toLabel="Transactions to date"
          period={transactionRange}
          from={fromDate}
          to={toDate}
          onPeriodChange={(range) => onFilterChange({ ...filter, range })}
          onFromChange={(from) => onFilterChange({ ...filter, from })}
          onToChange={(to) => onFilterChange({ ...filter, to })}
          presetOptions={transactionDates}
          customValue="custom"
          maxDate={today}
          wrapPresetLabel
          constrainDates
        >
          <WorkspaceFilterSelect
            label="Transaction type"
            value={transactionType}
            options={transactionTypes}
            onChange={(type) => onFilterChange({ ...filter, type })}
          />
        </DateRangeFilter>
      </WorkspaceFilterSection>
      {invalidRange && (
        <p role="alert">Choose a valid date range ending on or before today.</p>
      )}
      {filteredHistory.length ? (
        <TableRegion className="staff-table-region">
          <WorkspaceTable
            embedded
            tableClassName="staff-table"
            header={<tr>
              <th>Date</th>
              <th>Type</th>
              <th>Amount</th>
              <th>Method</th>
              <th>Remarks</th>
            </tr>}
          >
            {filteredHistory.map((payment) => (
              <tr key={payment.id}>
                <td>{payment.date}</td>
                <td>{payment.paymentType}</td>
                <td>{formatINR(parseStaffPaise(payment.amount))}</td>
                <td>{payment.method}</td>
                <td>{payment.remarks || "—"}</td>
              </tr>
            ))}
          </WorkspaceTable>
        </TableRegion>
      ) : (
        <p className="staff-muted">
          {live ? "Staff payment history is unavailable." : `There are no payments for ${staffName} in the selected date range.`}
        </p>
      )}
    </>
  );
}
