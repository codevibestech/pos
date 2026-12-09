import * as C from "@pos/contracts";
import { deviceQuotationSerial, formatDeviceQuotationNumber } from "@pos/domain";
import { LocalWorkspaceModel, localCompare, localConflict, localInvalid } from "./workspace-local-model.ts";
import {
  quotationChangeProblem,
  quotationFinancialYear,
  quotationInvoiceProblem,
  quotationNumberProblem,
  type QuotationRuleProblem,
} from "./quotation-rules.ts";

/**
 * Offline manual quotations (DWP-039). Reads mirror the Quotations API; writes save the
 * same request as a queued upload command and apply it locally. Numbers come from this
 * device's own series and are issued inside the platform's exclusive local transaction.
 */
export type QuotationDevice = { deviceId: string; counterCode: string };
type Code = (typeof C.quotationCommandOperations)[number];
/** Shown until the server's copy, with the account name, is downloaded. */
export const LOCAL_QUOTATION_ACTOR = "This device (not yet synced)";

const raise = (problem: QuotationRuleProblem | null) => {
  if (problem) return problem.kind === "conflict" ? localConflict(problem.message) : localInvalid(problem.message);
};
const quotations = (model: LocalWorkspaceModel) => model.all("quotation", C.quotationSchema);
const quotation = (model: LocalWorkspaceModel, id: string) => model.get("quotation", C.uuidSchema.parse(id), C.quotationSchema);
const summary = ({ versions: _versions, ...rest }: C.Quotation) => C.quotationSummarySchema.parse(rest);

/**
 * Next serial = highest serial of this device's numbers for the year among downloaded
 * quotations and every local create command, including voided ones, plus one. So a
 * number is never reused, even after an owner discards an unaccepted offline quotation.
 */
export function nextLocalQuotationNumber(model: LocalWorkspaceModel, device: QuotationDevice, date: string) {
  const year = quotationFinancialYear(date);
  const numbers = [
    ...quotations(model).map((row) => row.number),
    ...model.data.commands.flatMap((entry) => entry.save.command.operation === "quotation.create"
      ? [(entry.save.command.payload as { number: string }).number] : []),
  ];
  const highest = Math.max(0, ...numbers.map((number) => deviceQuotationSerial(number, device.counterCode, year) ?? 0));
  return formatDeviceQuotationNumber(device.counterCode, year, highest + 1);
}

function checkReferences(model: LocalWorkspaceModel, draft: C.QuotationDocumentDraft) {
  model.party(draft.party.id, true);
  for (const line of draft.lines) model.item(line.itemId, true);
}

function nextVersion(model: LocalWorkspaceModel, current: C.Quotation, action: C.Quotation["versions"][number]["action"], changes: Partial<C.Quotation>) {
  const draft = changes.draft ?? current.draft;
  const version = current.version + 1;
  return C.quotationSchema.parse({
    ...current, ...changes, version, updatedAt: model.now,
    versions: [...current.versions, { version, action, actorId: model.scope.userId, actorName: LOCAL_QUOTATION_ACTOR, at: model.now, draft }],
  });
}

export function readLocalQuotations(model: LocalWorkspaceModel, operation: string, args: unknown[]) {
  if (operation === "get") return quotation(model, String(args[0]));
  if (operation !== "list") return localInvalid("This quotation operation is unavailable.");
  const query = C.quotationListQuerySchema.parse(args[0] ?? {});
  const rows = quotations(model)
    .filter((row) => !query.status || row.status === query.status)
    .sort((a, b) => localCompare(b.date, a.date) || localCompare(b.number, a.number));
  return C.quotationListResponseSchema.parse({
    quotations: rows.slice(query.offset, query.offset + query.limit).map(summary),
    nextOffset: rows.length > query.offset + query.limit ? query.offset + query.limit : null,
  });
}

export function planLocalQuotation(model: LocalWorkspaceModel, code: Code, id: string, payload: unknown): C.LocalSave {
  if (code === "quotation.create") {
    const request = C.offlineCreateQuotationSchema.parse(payload);
    if (model.records.has(`quotation:${request.id}`)) localConflict("This quotation ID already exists");
    if (quotations(model).some((row) => row.number === request.number)) localConflict("This quotation number is already in use");
    const counterCode = request.number.split("/")[1]!;
    raise(quotationNumberProblem(request.number, counterCode, request.draft.date));
    checkReferences(model, request.draft);
    const saved = C.quotationSchema.parse({
      id: request.id, number: request.number, deviceId: deviceFor(model, request.number), status: "open", version: 1,
      partyId: request.draft.party.id, date: request.draft.date, expiresOn: request.draft.expiresOn || null, invoiceId: null,
      draft: request.draft, createdAt: model.now, updatedAt: model.now,
      versions: [{ version: 1, action: "created", actorId: model.scope.userId, actorName: LOCAL_QUOTATION_ACTOR, at: model.now, draft: request.draft }],
    });
    return model.command(code, id, request, [model.record("quotation", id, saved)], [], [], saved);
  }
  const current = quotation(model, id);
  let saved: C.Quotation;
  let references: string[] = [];
  let request: { mutationId: string };
  if (code === "quotation.update") {
    const update = C.updateQuotationSchema.parse(payload);
    raise(quotationChangeProblem(current, update.baseVersion, "update", update.draft.date));
    checkReferences(model, update.draft);
    saved = nextVersion(model, current, "updated", {
      draft: update.draft, partyId: update.draft.party.id, date: update.draft.date, expiresOn: update.draft.expiresOn || null,
    });
    request = update;
  } else if (code === "quotation.cancel") {
    const cancel = C.cancelQuotationSchema.parse(payload);
    raise(quotationChangeProblem(current, cancel.baseVersion, "cancel"));
    saved = nextVersion(model, current, "cancelled", { status: "cancelled" });
    request = cancel;
  } else {
    const convert = C.convertQuotationSchema.parse(payload);
    raise(quotationChangeProblem(current, convert.baseVersion, "convert"));
    const record = model.records.get(`transaction:${convert.invoiceId}`);
    const invoice = record ? C.postedTransactionSchema.parse(record.value) : null;
    raise(quotationInvoiceProblem(invoice && {
      kind: invoice.kind, partyId: invoice.partyId,
      cancelled: model.all("transaction-cancellation", C.cancellationFactSchema).some((row) => row.transactionId === invoice.id),
      linkedQuotationId: quotations(model).find((row) => row.invoiceId === invoice.id)?.id ?? null,
    }, current));
    saved = nextVersion(model, current, "converted", { status: "converted", invoiceId: convert.invoiceId });
    // Waits for the invoice's own upload, so the server sees the invoice before the link.
    references = [convert.invoiceId];
    request = convert;
  }
  return model.command(code, id, request, [model.record("quotation", id, saved)], [], [], saved, references);
}

/** The device that issued a locally saved number: the one recorded when it was first saved (also on reviewed retries), else this device. */
function deviceFor(model: LocalWorkspaceModel, number: string) {
  const prior = model.data.commands.find((entry) => entry.save.command.operation === "quotation.create" &&
    (entry.save.command.payload as { number: string }).number === number);
  return (prior?.save.result as C.Quotation | undefined)?.deviceId ?? model.device?.deviceId ?? localInvalid("Renew offline access to save quotations on this device.");
}

/**
 * Turn a Quotations client call into a validated command, or null for reads. Create
 * issues this device's next number; an exact retry keeps the number it was first saved with.
 */
export function localQuotationCommand(
  model: LocalWorkspaceModel,
  operation: C.QuotationWorkspaceOperation,
  args: unknown[],
): { code: Code; id: string; payload: unknown } | null {
  const object = (value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : localInvalid("Supply a mutation request.");
  if (operation === "create") {
    const request = C.createQuotationSchema.parse(args[0]);
    if (request.number) localInvalid("This device issues quotation numbers itself. Leave the number out.");
    const prior = model.data.commands.find((entry) => entry.save.command.mutationId === request.mutationId)?.save.command.payload as { number?: string } | undefined;
    const device = model.device;
    if (!prior && !device) localInvalid("Renew offline access to save quotations on this device.");
    return { code: "quotation.create", id: request.id, payload: { ...request, number: prior?.number ?? nextLocalQuotationNumber(model, device!, request.draft.date) } };
  }
  if (operation === "list" || operation === "get") return null;
  return { code: C.quotationWorkspaceWrites[operation], id: C.uuidSchema.parse(args[0]), payload: object(args[1]) };
}
