import * as C from "@pos/contracts";
import { LocalWorkspaceModel, localConflict, localRequired } from "./workspace-local-model.ts";
import { planWorkspaceCommand } from "./workspace-local.ts";

type Entry = C.LocalWorkspaceData["commands"][number];
export function affectedLocalChanges(
  data: C.LocalWorkspaceData,
  rootId: string,
  allowAccepted = false,
): Entry[] {
  const root = localRequired(
    data.commands.find((entry) => entry.save.command.mutationId === rootId),
  );
  if (root.resolutionId) localConflict("This change has already been resolved.");
  if (!["conflict", "rejected"].includes(root.status))
    localConflict(
      "Only a server-confirmed failed change can be resolved. Uncertain uploads must finish result lookup first.",
    );
  const ids = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of data.commands)
      if (
        !entry.resolutionId &&
        !ids.has(entry.save.command.mutationId) &&
        entry.save.command.dependsOn.some((id) => ids.has(id))
      ) {
        ids.add(entry.save.command.mutationId);
        changed = true;
      }
  }
  const affected = data.commands.filter((entry) => ids.has(entry.save.command.mutationId));
  if (!allowAccepted && affected.some((entry) => entry.status === "accepted"))
    localConflict(
      "An affected change was already accepted. Download its result before reviewing recovery.",
    );
  return affected;
}
type ChangeResource = { entity: C.LocalRecord["entity"]; recordId: string };
const linkedId = (value: unknown, key: "transactionId" | "sourceId" | "staffId") =>
  value && typeof value === "object" && key in value
    ? (value as Record<string, unknown>)[key]
    : undefined;
/**
 * Records a saved local change touches, for "pending sync" markers on lists.
 * Financial follow-ups (revision, cancellation, allocation, linked return) and
 * attendance days are stored under their own record IDs, so the invoice or staff
 * member they change is added too — otherwise its row looks synchronized while
 * the change is still queued.
 */
export function localChangeResources(save: C.LocalSave): ChangeResource[] {
  const resources: ChangeResource[] = [];
  const seen = new Set<string>();
  const add = (entity: ChangeResource["entity"], recordId: unknown) => {
    if (typeof recordId !== "string" || seen.has(entity + ":" + recordId)) return;
    seen.add(entity + ":" + recordId);
    resources.push({ entity, recordId });
  };
  for (const row of save.records) {
    add(row.entity, row.recordId);
    if (
      row.entity === "transaction-cancellation" ||
      row.entity === "transaction-revision" ||
      row.entity === "payment-allocation"
    )
      add("transaction", linkedId(row.value, "transactionId"));
    if (row.entity === "transaction") add("transaction", linkedId(row.value, "sourceId"));
    if (row.entity === "staff-attendance") add("staff", linkedId(row.value, "staffId"));
  }
  for (const row of save.stock) {
    add("item", row.itemId);
    add("godown", row.godownId);
  }
  for (const row of save.ledger) add("party", row.partyId);
  return resources;
}
export function localChangeSummaries(
  data: C.LocalWorkspaceData,
): ReturnType<typeof C.localChangeSummarySchema.parse>[] {
  const byId = new Map(data.commands.map((entry) => [entry.save.command.mutationId, entry]));
  const blockedIds = new Set<string>();
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const entry of data.commands) {
      const command = entry.save.command;
      if (entry.status !== "pending" || entry.resolutionId || blockedIds.has(command.mutationId))
        continue;
      if (
        command.dependsOn.some((id) => {
          const parent = byId.get(id);
          return (
            !parent ||
            !!parent.resolutionId ||
            ["conflict", "rejected"].includes(parent.status) ||
            blockedIds.has(id)
          );
        })
      ) {
        blockedIds.add(command.mutationId);
        expanded = true;
      }
    }
  }
  return data.commands.map((entry) => {
    const command = entry.save.command;
    const record =
      entry.save.records.find((row) => "name" in row.value) ??
      data.records.find((row) => row.recordId === command.resourceId && "name" in row.value);
    const label = C.isFinancialCommand(command.operation)
      ? (() => {
          const issued = C.financialIssueSchema.parse(
            (command.payload as { issued: unknown }).issued,
          );
          return `${issued.transaction.number} · ${issued.transaction.partyNameSnapshot}`;
        })()
      : C.isQuotationCommand(command.operation)
        ? (() => {
            const quote = C.quotationSchema.safeParse(entry.save.result);
            return quote.success ? `${quote.data.number} · ${quote.data.draft.party.name}` : "Quotation";
          })()
        : record && "name" in record.value
          ? record.value.name
          : command.operation;
    const blocked = blockedIds.has(command.mutationId);
    const receipt = entry.receipt ? C.commandReceiptSchema.parse(entry.receipt) : null;
    return C.localChangeSummarySchema.parse({
      mutationId: command.mutationId,
      operation: command.operation,
      resourceId: command.resourceId,
      label,
      status: entry.resolutionId
        ? "resolved"
        : entry.status === "accepted"
          ? entry.reconciled
            ? "synchronized"
            : "accepted"
          : blocked
            ? "blocked"
            : entry.status,
      message: receipt?.error?.message ?? (blocked ? "Waiting for an earlier local change." : ""),
      stockCount: entry.save.stock.length,
      ledgerCount: entry.save.ledger.length,
      resolutionId: entry.resolutionId ?? null,
    });
  });
}
export function inspectLocalChange(
  data: C.LocalWorkspaceData,
  mutationId: string,
  decision: C.ResolutionDecision | null,
): C.ChangeInspection {
  const original = localRequired(
    data.commands.find((entry) => entry.save.command.mutationId === mutationId),
  );
  const summaries = localChangeSummaries(data),
    change = localRequired(summaries.find((row) => row.mutationId === mutationId));
  const affected = decision
    ? data.commands.filter((entry) =>
        decision.members.some((member) => member.mutationId === entry.save.command.mutationId),
      )
    : ["conflict", "rejected"].includes(original.status) && !original.resolutionId
      ? affectedLocalChanges(data, mutationId, true)
      : [original];
  const parents = new Set(original.save.command.dependsOn);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const entry of data.commands)
      if (parents.has(entry.save.command.mutationId))
        for (const id of entry.save.command.dependsOn)
          if (!parents.has(id)) {
            parents.add(id);
            expanded = true;
          }
  }
  return C.changeInspectionSchema.parse({
    blockers: summaries.filter(
      (row) => parents.has(row.mutationId) && ["conflict", "rejected"].includes(row.status),
    ),
    change,
    original: original.save,
    receipt: original.receipt ?? null,
    originals: affected.map((entry) => entry.save),
    affected: affected.map((entry) =>
      localRequired(summaries.find((row) => row.mutationId === entry.save.command.mutationId)),
    ),
    confirmed: data.records,
    decision,
  });
}
function mappedValue(value: unknown, ids: Map<string, string>, key = ""): unknown {
  if (typeof value === "string")
    return key === "id" || /Ids?$/.test(key) ? (ids.get(value) ?? value) : value;
  if (Array.isArray(value)) return value.map((row) => mappedValue(row, ids, key));
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value).map(([name, row]) => [name, mappedValue(row, ids, name)]),
    );
  return value;
}
function projectedVersion(model: LocalWorkspaceModel, command: C.LocalCommand): number {
  const op = command.operation,
    id = command.resourceId;
  const entity = op.startsWith("party-category.")
    ? "party-category"
    : op.startsWith("party-custom-field.")
      ? "party-custom-field"
      : op.startsWith("party.")
        ? "party"
        : op.startsWith("item-pricing.")
          ? "item-pricing"
          : op.startsWith("item-category.")
            ? "item-category"
            : op.startsWith("item-settings.")
              ? "item-settings"
              : op.startsWith("godown.")
                ? "godown"
                : op === "business.patch"
                  ? "business"
                  : "item";
  if (entity === "item-pricing" && !model.records.has(`item-pricing:${id}`)) return 0;
  return localRequired(model.records.get(`${entity}:${id}`)).version;
}
/** Replanning is a preview only. The owner must explicitly approve every affected command. */
export function previewLocalResolution(options: {
  data: C.LocalWorkspaceData;
  scope: C.LocalWorkspaceScope;
  rootId: string;
  action: "discard" | "replace";
  payload?: unknown;
  corrections?: { mutationId: string; payload?: unknown }[] | undefined;
  newRecords: boolean;
  now: string;
  newId(): string;
}): C.ResolutionPreview {
  const { scope, rootId, action, newId, now } = options;
  const affected = affectedLocalChanges(options.data, rootId);
  if (
    options.newRecords &&
    affected.some((row) => C.isFinancialCommand(row.save.command.operation))
  )
    localConflict("Issued dependent documents require their original resource IDs.");
  const edits = new Map((options.corrections ?? []).map((row) => [row.mutationId, row.payload]));
  if (
    edits.size !== (options.corrections?.length ?? 0) ||
    [...edits.keys()].some((id) => !affected.some((entry) => entry.save.command.mutationId === id))
  )
    localConflict("Corrections must belong to the displayed dependent changes.");
  const body = (command: C.LocalCommand) =>
    edits.has(command.mutationId)
      ? edits.get(command.mutationId)
      : command.mutationId === rootId && options.payload !== undefined
        ? options.payload
        : command.payload;
  const summaries = localChangeSummaries(options.data),
    ids = new Map<string, string>();
  const data = C.localWorkspaceDataSchema.parse(options.data);
  const excluded = new Set(affected.map((entry) => entry.save.command.mutationId));
  data.commands = data.commands.map((entry) =>
    excluded.has(entry.save.command.mutationId) ? { ...entry, resolutionId: rootId } : entry,
  );
  const replacements: C.LocalSave[] = [];
  const members = affected.map((entry) => ({
    mutationId: entry.save.command.mutationId,
    replacementId: null as string | null,
  }));
  if (action === "replace") {
    for (const entry of affected) {
      const command = entry.save.command;
      if (C.isFinancialCommand(command.operation)) {
        if (
          options.newRecords ||
          C.canonicalJson(body(command)) !== C.canonicalJson(command.payload)
        )
          localConflict(
            "Issued financial commands cannot be edited, rebased or renumbered. Retry the original values or explicitly void the unaccepted local branch.",
          );
        continue;
      }
      if (options.newRecords && command.operation.endsWith(".create"))
        ids.set(command.resourceId, newId());
      const payload = body(command);
      if (
        payload &&
        typeof payload === "object" &&
        "openingEntry" in payload &&
        payload.openingEntry &&
        typeof payload.openingEntry === "object" &&
        "id" in payload.openingEntry &&
        typeof payload.openingEntry.id === "string"
      )
        ids.set(payload.openingEntry.id, newId());
    }
    const remaining = [...affected];
    const done = new Set<string>();
    while (remaining.length) {
      const index = remaining.findIndex((entry) =>
        entry.save.command.dependsOn.every((id) => !excluded.has(id) || done.has(id)),
      );
      if (index < 0)
        localConflict("The saved dependency graph is invalid. Export recovery before continuing.");
      const entry = remaining.splice(index, 1)[0]!,
        old = entry.save.command;
      const financial = C.isFinancialCommand(old.operation);
      const raw = (financial ? body(old) : mappedValue(body(old), ids)) as Record<string, unknown>;
      if (
        !financial &&
        affected.some((row) => C.isFinancialCommand(row.save.command.operation)) &&
        C.canonicalJson(body(old)) !== C.canonicalJson(old.payload)
      )
        localConflict(
          "Preserve master-data values required by issued dependent documents. Review a separate correction after resolving this branch.",
        );
      const resourceId = ids.get(old.resourceId) ?? old.resourceId,
        relatedId = old.relatedId ? (ids.get(old.relatedId) ?? old.relatedId) : undefined;
      const model = new LocalWorkspaceModel(data, scope, now, newId);
      const payload = {
        ...raw,
        mutationId: newId(),
        ...(!financial && "baseVersion" in raw
          ? { baseVersion: projectedVersion(model, { ...old, resourceId }) }
          : {}),
      };
      // Report field validation before the envelope checks retry/resource identity.
      C.localCommandValidators[old.operation].parse(payload);
      const command = C.localCommandSchema.parse({
        operation: old.operation,
        mutationId: payload.mutationId,
        resourceId,
        relatedId,
        payload,
      });
      const save = planWorkspaceCommand(model, command);
      // Carry explicit original dependencies, mapped to the newly reviewed chain.
      save.command.dependsOn = [
        ...new Set([
          ...save.command.dependsOn,
          ...old.dependsOn.filter((id) => !excluded.has(id)),
          ...old.dependsOn.flatMap((id) => (ids.has(id) ? [ids.get(id)!] : [])),
        ]),
      ];
      C.localSaveSchema.parse(save);
      replacements.push(save);
      members.find((row) => row.mutationId === old.mutationId)!.replacementId =
        save.command.mutationId;
      data.commands.push({ save, status: "pending", reconciled: false });
      ids.set(old.mutationId, save.command.mutationId);
      done.add(old.mutationId);
    }
  }
  return C.resolutionPreviewSchema.parse({
    id: newId(),
    rootId,
    action,
    expiresAt: new Date(new Date(now).getTime() + 10 * 60 * 1000).toISOString(),
    affected: affected.map((entry) =>
      localRequired(summaries.find((row) => row.mutationId === entry.save.command.mutationId)),
    ),
    replacements,
    members,
    confirmed: options.data.records,
  });
}
