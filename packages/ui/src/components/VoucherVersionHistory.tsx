import { useId } from "react";
import type { VoucherHistoryEntry } from "@pos/contracts";
import "../workspace/reports/audit-voucher.css";
import { FormInput } from "./FormControls.tsx";

const dates = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});
const times = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/** Shared version-history sidebar for voucher and quotation document views. */
export function VoucherVersionHistory({
  entries,
  selectedId,
  onSelect,
}: {
  entries: readonly (Omit<VoucherHistoryEntry, 'action'> & { action: VoucherHistoryEntry['action'] | 'updated' | 'converted' })[];
  selectedId?: string;
  onSelect?: (id: string) => void;
}) {
  const titleId = useId(),
    group = useId();
  return (
    <aside className="voucher-history" aria-labelledby={titleId}>
      <div className="voucher-history-panel">
        <h2 id={titleId}>Version History</h2>
        {!entries.length && <p>No history available.</p>}
        {entries.map((entry) => (
          <label className="voucher-history-entry" key={entry.id}>
            <span className="voucher-version">{entry.version}</span>
            <span>
              {dates.format(new Date(entry.at))} {times.format(new Date(entry.at))}
              <small>
                {{ created: "Created", updated: "Updated", deleted: "Deleted", converted: "Converted" }[entry.action]} by{" "}
                <span>{entry.actorName}</span>
              </small>
            </span>
            <FormInput
              type="radio"
              name={group}
              checked={entry.id === (selectedId ?? entries[entries.length - 1]?.id)}
              readOnly={!onSelect}
              onChange={() => onSelect?.(entry.id)}
              aria-label={`Version ${entry.version}`}
            />
          </label>
        ))}
      </div>
    </aside>
  );
}
