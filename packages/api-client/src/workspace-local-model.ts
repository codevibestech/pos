import * as C from "@pos/contracts";
import { sumPaise, sumQuantities, invoiceOutstandingPaise } from "@pos/domain";
import { ApiError } from "./index.ts";
import { financialSources } from "./workspace-financial-sources.ts";

export function localConflict(message: string): never {
  throw new ApiError(409, "local_conflict", message);
}
export function localInvalid(message: string): never {
  throw new ApiError(400, "invalid_request", message);
}
export function localRequired<T>(value: T | null | undefined): T {
  if (value == null)
    throw new ApiError(404, "not_found", "Record is unavailable in this workspace.");
  return value;
}
export function localPage<T>(rows: T[], query: { page: number; perPage: number }) {
  return rows.slice((query.page - 1) * query.perPage, query.page * query.perPage);
}
export const localCompare = (left: string, right: string) =>
  left < right ? -1 : left > right ? 1 : 0;

/** Portable projection over confirmed facts and durable overlays; platform owns transactions. */
export class LocalWorkspaceModel {
  readonly data: C.LocalWorkspaceData;
  readonly records = new Map<string, C.LocalRecord>();
  readonly stock: C.LocalSave["stock"];
  readonly ledger: C.LocalSave["ledger"];
  readonly scope: C.LocalWorkspaceScope;
  readonly now: string;
  readonly newId: () => string;
  /** Registered device from the signed offline grant, when the platform supplies it (quotation numbering). */
  device?: { deviceId: string; counterCode: string };
  constructor(
    data: C.LocalWorkspaceData,
    scope: C.LocalWorkspaceScope,
    now: string,
    newId: () => string,
  ) {
    this.scope = scope;
    this.now = now;
    this.newId = newId;
    this.data = data;
    for (const record of data.records)
      this.records.set(`${record.entity}:${record.recordId}`, record);
    const financialEchoes = new Map(
      data.records
        .filter((record) => record.entity === "financial-issue")
        .map((record) => [record.recordId, C.canonicalJson(record.value)]),
    );
    const active = data.commands.filter((entry) => {
      if (entry.reconciled || entry.resolutionId) return false;
      if (!C.isFinancialCommand(entry.save.command.operation)) return true;
      const issued = (entry.save.command.payload as { issued: C.FinancialIssue }).issued;
      return financialEchoes.get(issued.id) !== C.canonicalJson(issued);
    });
    for (const entry of active)
      for (const record of entry.save.records)
        this.records.set(`${record.entity}:${record.recordId}`, record);
    const echoed = new Set(data.stock.map((row) => row.refId).filter(Boolean));
    this.stock = [
      ...data.stock,
      ...active.flatMap((entry) =>
        echoed.has(entry.save.command.mutationId) ? [] : entry.save.stock,
      ),
    ];
    const ledgerIds = new Set(data.ledger.map((row) => row.id));
    this.ledger = [
      ...data.ledger,
      ...active.flatMap((entry) => entry.save.ledger.filter((row) => !ledgerIds.has(row.id))),
    ];
  }
  today() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(this.now),
    );
  }
  all<T>(entity: C.LocalRecord["entity"], schema: { parse(input: unknown): T }): T[] {
    return [...this.records.values()]
      .filter((row) => row.entity === entity)
      .map((row) => schema.parse(row.value));
  }
  get<T>(entity: C.LocalRecord["entity"], id: string, schema: { parse(input: unknown): T }): T {
    return schema.parse(localRequired(this.records.get(`${entity}:${id}`)).value);
  }
  item(id: string, active = true) {
    const item = this.get("item", id, C.itemSchema);
    if (active && item.deletedAt) localConflict("Restore the item before editing it.");
    return item;
  }
  party(id: string, active = false) {
    const party = this.get("party", id, C.partySchema);
    if (active && party.archivedAt) localConflict("Restore the party before editing it.");
    return party;
  }
  version(actual: number, expected: number) {
    if (actual !== expected) localConflict("This record changed locally. Reopen it before saving.");
  }
  dated(date: string) {
    if (date > this.today()) localInvalid("Stock cannot be posted in the future.");
  }
  godown(id: string, active = false) {
    const row = this.get("godown", id, C.godownSchema);
    if (active && row.archived) localConflict("Choose an active godown.");
    return row;
  }
  balance(id: string, date: string) {
    return sumPaise(
      this.ledger
        .filter((row) => row.partyId === id && row.date <= date)
        .map((row) => row.amountPaise),
    );
  }
  stockRows(itemId: string, batchId?: string) {
    return this.stock.filter(
      (row) => row.itemId === itemId && (batchId === undefined || row.batchId === batchId),
    );
  }
  stockBalance(rows: C.LocalSave["stock"]) {
    const ids = [...new Set(rows.map((row) => row.godownId))].sort((a, b) =>
      a === "main" ? -1 : b === "main" ? 1 : localCompare(a, b),
    );
    return {
      totalQtyMilli: sumQuantities(rows.map((row) => row.qtyMilli)),
      balances: ids.map((godownId) => ({
        godownId,
        qtyMilli: sumQuantities(
          rows.filter((row) => row.godownId === godownId).map((row) => row.qtyMilli),
        ),
      })),
    };
  }
  itemActivity(id: string) {
    const hasInvoiceActivity =
      this.all("transaction", C.postedTransactionSchema).some((row) =>
        row.lines.some((line) => line.itemId === id),
      ) ||
      this.all("legacy-invoice", C.legacyInvoiceFactSchema).some(
        (row) => !row.itemIds || row.itemIds.includes(id),
      );
    return { hasStockActivity: this.stockRows(id).length > 0, hasInvoiceActivity };
  }
  partyHistory(id: string) {
    return (
      this.ledger.some((row) => row.partyId === id && row.source === "ledger") ||
      this.all("transaction", C.postedTransactionSchema).some((row) => row.partyId === id) ||
      this.all("legacy-invoice", C.legacyInvoiceFactSchema).some((row) => row.partyId === id)
    );
  }
  overdue(date: string) {
    const { documents, cancelled, allocations } = financialSources(this, date);
    const docs = documents.filter((row) => !cancelled.has(row.id));
    const payments = new Map(docs.map((row) => [row.id, row]));
    const activeParties = new Set(
      this.all("party", C.partySchema)
        .filter((row) => !row.archivedAt)
        .map((row) => row.id),
    );
    const amounts = (kind: "sale" | "purchase") =>
      docs
        .filter(
          (row) =>
            row.kind === kind &&
            row.dueDate &&
            row.dueDate < date &&
            activeParties.has(row.partyId),
        )
        .map((row) =>
          invoiceOutstandingPaise(
            row.totals.totalPaise,
            row.payments.map((part) => part.amountPaise),
            allocations
              .filter(
                (part) =>
                  part.transactionId === row.id &&
                  payments.get(part.paymentId)?.kind ===
                    (kind === "sale" ? "payment-in" : "payment-out"),
              )
              .map((part) => part.amountPaise),
            docs
              .filter(
                (ret) =>
                  ret.sourceId === row.id &&
                  (ret.kind === "sales-return" || ret.kind === "purchase-return"),
              )
              .map((ret) => ret.totals.totalPaise),
          ),
        );
    return {
      overdueReceivablePaise: sumPaise(amounts("sale")),
      overduePayablePaise: sumPaise(amounts("purchase")),
    };
  }
  record(entity: C.LocalRecord["entity"], id: string, value: unknown): C.LocalRecord {
    return C.localRecordSchema.parse({
      entity,
      recordId: id,
      version: (value as { version?: number }).version ?? 0,
      value,
    });
  }
  /** Resource chains and referenced definitions/items/locations retain original base versions. */
  command(
    operation: C.LocalCommand["operation"],
    resourceId: string,
    payload: unknown,
    records: C.LocalRecord[],
    stock: C.LocalSave["stock"],
    ledger: C.LocalSave["ledger"],
    result: unknown,
    references: string[] = [],
    relatedId?: string,
  ): C.LocalSave {
    const mutationId = (payload as { mutationId: string }).mutationId;
    const ids = new Set([resourceId, ...references].filter(Boolean));
    const active = this.data.commands.filter((entry) => !entry.reconciled && !entry.resolutionId);
    const dependencies = new Set<string>();
    for (const id of ids) {
      const previous = [...active].reverse().find((entry) => {
        const command = entry.save.command;
        if (id === this.scope.businessId) {
          if (operation === "stock.transfer") return false;
          if (operation === "item.create" || operation === "item.update")
            return command.operation === "item-settings.patch";
        }
        if (
          (operation === "business.patch" ||
            operation === "item-settings.patch" ||
            operation === "staff.settings") &&
          id === resourceId
        )
          return command.operation === operation;
        // Staff attendance days are independent of each other and of later profile
        // edits; a day waits only for its staff profile chain and earlier saves of that day.
        if (
          C.isStaffCommand(operation) &&
          command.operation === "staff.attendance" &&
          command.resourceId === id
        )
          return false;
        const sameResource =
          command.resourceId === id && !(operation === "stock.transfer" && id === resourceId);
        return (
          sameResource ||
          entry.save.records.some((row) => row.recordId === id) ||
          (C.isFinancialCommand(operation) &&
            entry.save.ledger.some((row) => row.partyId === id)) ||
          entry.save.stock.some(
            (row) =>
              row.itemId === id || (operation === "godown.patch" && row.godownId === resourceId),
          )
        );
      });
      if (previous) dependencies.add(previous.save.command.mutationId);
    }
    if (operation === "godown.patch")
      for (const entry of active)
        if (entry.save.stock.some((row) => row.godownId === resourceId))
          dependencies.add(entry.save.command.mutationId);
    return C.localSaveSchema.parse({
      command: {
        operation,
        resourceId,
        mutationId,
        payload,
        relatedId,
        dependsOn: [...dependencies],
      },
      records,
      stock,
      ledger,
      result,
    });
  }
}
