import * as C from "@pos/contracts";
import { cashBankEntryProblem, readCashBankStatement, readCashBankSummary, type CashBankSources } from "./cash-bank-rules.ts";
import { LocalWorkspaceModel, localConflict, localInvalid } from "./workspace-local-model.ts";

/**
 * Offline Cash & Bank (DWP-040). Reads derive balances from the local workspace exactly as
 * the API does; an entry is saved as a queued cash-bank.entry upload and applied locally.
 */
function sources(model: LocalWorkspaceModel): CashBankSources {
  const cancellations = model.all("transaction-cancellation", C.cancellationFactSchema);
  return {
    transactions: model.all("transaction", C.postedTransactionSchema),
    cancellations: new Map(cancellations.map((row) => [row.transactionId, { id: row.id, date: row.date }])),
    banks: model.all("bank-account", C.bankAccountSchema),
    entries: model.all("cash-bank-entry", C.cashBankEntrySchema),
  };
}

export function readLocalCashBank(model: LocalWorkspaceModel, operation: string, args: unknown[]) {
  if (operation === "summary") return readCashBankSummary(sources(model));
  if (operation === "statement") {
    const query = C.cashBankStatementQuerySchema.parse(args[0]);
    const all = sources(model);
    if (query.account !== C.CASH_IN_HAND && !all.banks.some((bank) => bank.id === query.account)) localInvalid("Choose a bank account of this business");
    return readCashBankStatement(all, query);
  }
  return localInvalid("This Cash & Bank operation is unavailable.");
}

export function planLocalCashBank(model: LocalWorkspaceModel, id: string, payload: unknown): C.LocalSave {
  const request = C.createCashBankEntrySchema.parse(payload);
  if (request.id !== id) localInvalid("resourceId must be the entry ID");
  if (model.records.has(`cash-bank-entry:${id}`)) localConflict("This entry ID is already in use");
  const problem = cashBankEntryProblem(request, sources(model), model.today());
  if (problem) return problem.kind === "conflict" ? localConflict(problem.message) : localInvalid(problem.message);
  const entry = C.cashBankEntrySchema.parse({
    id, kind: request.kind, account: request.account, toAccount: request.toAccount, amountPaise: request.amountPaise,
    date: request.date, remarks: request.remarks, createdAt: model.now, createdByUserId: model.scope.userId,
  });
  // Waits for the upload of any bank account created on this device.
  const banks = [request.account, request.toAccount].filter((value): value is string => value !== null && value !== C.CASH_IN_HAND);
  return model.command("cash-bank.entry", id, request, [model.record("cash-bank-entry", id, entry)], [], [], { entry }, banks);
}
