import { createContext, useContext, type ReactNode } from "react";
import type { CommandQueueView, LocalRecord } from "@pos/contracts";

const Changes = createContext<CommandQueueView["records"]>([]);
export function LocalChangeIndicatorsProvider({
  records,
  children,
}: {
  records: CommandQueueView["records"];
  children: ReactNode;
}) {
  return <Changes.Provider value={records}>{children}</Changes.Provider>;
}
export function LocalRecordSyncStatus({
  entity,
  id,
}: {
  entity: LocalRecord["entity"];
  id: string;
}) {
  const entry = useContext(Changes).find((row) => row.entity === entity && row.recordId === id);
  if (!entry) return null;
  const label =
    entry.state === "conflict"
      ? "Needs review"
      : entry.state === "blocked"
        ? "Waiting for review"
        : entry.state === "accepted"
          ? "Awaiting download"
          : "Pending sync";
  return (
    <span
      className="ml-2 inline-block rounded border border-amber-300 bg-amber-50 px-1 text-xs"
      title="This view includes a saved local change."
    >
      {label}
    </span>
  );
}
