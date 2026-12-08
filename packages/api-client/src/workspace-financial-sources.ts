import * as C from "@pos/contracts";
import type { LocalWorkspaceModel } from "./workspace-local-model.ts";

/** One effective-date source projection for module cards and financial reports. */
const indiaDay = (timestamp: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(timestamp));
export function financialSources(model: LocalWorkspaceModel, asOfDate?: string) {
  const revisions = model.all("transaction-revision", C.invoiceRevisionFactSchema);
  const documents = model
    .all("transaction", C.postedTransactionSchema)
    .map(
      (original) =>
        revisions
          .filter(
            (row) =>
              row.transactionId === original.id && (!asOfDate || row.effectiveDate <= asOfDate),
          )
          .sort((a, b) => b.version - a.version)[0]?.transaction ?? original,
    )
    .filter((row) => !asOfDate || row.date <= asOfDate);
  const cancelled = new Map(
    model
      .all("transaction-cancellation", C.cancellationFactSchema)
      .filter((row) => !asOfDate || row.date <= asOfDate)
      .map((row) => [row.transactionId, row]),
  );
  const allocations = model
    .all("payment-allocation", C.allocationFactSchema)
    .filter((row) => !asOfDate || (row.date ?? indiaDay(row.createdAt)) <= asOfDate);
  return { documents, cancelled, allocations };
}
