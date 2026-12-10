import * as C from "@pos/contracts";
import { ApiError } from "./index.ts";
import { LocalWorkspaceModel, localInvalid, localConflict } from "./workspace-local-model.ts";
import { readLocalParties, readLocalInventory } from "./workspace-local-reads.ts";
import { localPartyWrites, planLocalParty } from "./workspace-local-parties.ts";
import { localInventoryWrites, planLocalItem } from "./workspace-local-items.ts";
import { planLocalStock } from "./workspace-local-stock.ts";
import { planLocalFinancialCommand } from './workspace-local-posting.ts';
import { readLocalFinancials } from './workspace-local-financials.ts';
import { localStaffCommand, planLocalStaff, readLocalStaff } from './workspace-local-staff.ts';
import { planLocalCashBank, readLocalCashBank } from './workspace-local-cash-bank.ts';
import { localQuotationCommand, planLocalQuotation, readLocalQuotations, type QuotationDevice } from './workspace-local-quotations.ts';

export type LocalWorkspaceArea = "parties" | "inventory" | "business" | "financials" | "staff" | "quotations" | "cashBank";
export function localWorkspacePermission(
  area: LocalWorkspaceArea,
  operation: string,
): C.OfflinePermission {
  if (area === 'financials' && C.financialReadOperationSchema.safeParse(operation).success)
    return 'workspace.read';
  if (area === "staff" && C.staffWorkspaceOperationSchema.safeParse(operation).success)
    return Object.hasOwn(C.staffWorkspaceWrites, operation)
      ? C.staffWorkspaceWrites[operation as keyof typeof C.staffWorkspaceWrites]
      : "workspace.read";
  if (area === "quotations" && C.quotationWorkspaceOperationSchema.safeParse(operation).success)
    return Object.hasOwn(C.quotationWorkspaceWrites, operation)
      ? C.quotationWorkspaceWrites[operation as keyof typeof C.quotationWorkspaceWrites]
      : "workspace.read";
  // Balances show the business's money position: owner-only like the API. Reads use the
  // owner-only private bank read, so platforms treat them as reads, not changes.
  if (area === "cashBank" && C.cashBankWorkspaceOperationSchema.safeParse(operation).success)
    return operation === "createEntry" ? "cash-bank.entry" : "party-bank.read";
  if (area === "business") {
    if (operation === "saveBusinessProfile") return "business.patch";
    if (operation === "businessProfile" || operation === "businessCatalogs")
      return "workspace.read";
  }
  if (area === "parties") {
    if (Object.hasOwn(localPartyWrites, operation))
      return localPartyWrites[operation as keyof typeof localPartyWrites];
    if (["list", "summary", "get", "balance", "listCategories", "listFields"].includes(operation))
      return "workspace.read";
    if (operation === "bankDetails") return "party-bank.read";
  }
  if (area === "inventory") {
    if (operation === "createItem") return "item.create";
    if (Object.hasOwn(localInventoryWrites, operation))
      return localInventoryWrites[operation as keyof typeof localInventoryWrites];
    if (
      [
        "listItems",
        "searchItems",
        "listCategories",
        "listGodowns",
        "balances",
        "history",
        "itemActivity",
        "itemSettings",
        "listBatches",
        "listSerials",
        "itemPricing",
        "listPricingParties",
        "pricingParty",
        "loadGodownStock",
      ].includes(operation)
    )
      return "workspace.read";
  }
  throw new ApiError(
    400,
    "invalid_workspace_operation",
    "This workspace operation is unavailable.",
  );
}

/** Platform calls inside one exclusive local transaction, with no network work. */
export function executeLocalWorkspace(options: {
  area: LocalWorkspaceArea;
  operation: string;
  args: unknown[];
  scope: C.LocalWorkspaceScope;
  now: string;
  newId(): string;
  /** This registered device, from the signed grant; required to issue quotation numbers. */
  device?: QuotationDevice;
  read(): C.LocalWorkspaceData;
  commit(save: C.LocalSave): void;
}): unknown {
  const { area, operation, args, scope } = options;
  const permission = localWorkspacePermission(area, operation);
  if (
    !Array.isArray(args) ||
    (area !== "staff" && args.length >
      (operation === "createItem"
        ? 3
        : operation === "putItemPartyPrice" || operation === "deleteItemPartyPrice"
          ? 3
          : 2))
  )
    localInvalid("Invalid workspace arguments.");
  const model = () => {
    const value = new LocalWorkspaceModel(options.read(), scope, options.now, options.newId);
    if (options.device) value.device = options.device;
    return value;
  };
  const apply = (
    code: C.LocalCommand["operation"],
    id: string,
    input: unknown,
    relatedId?: string,
  ) => {
    const command = C.localCommandSchema.parse({
      operation: code,
      resourceId: id,
      payload: input,
      mutationId: (input as { mutationId: string }).mutationId,
      relatedId,
    });
    const state = model();
    const previous = state.data.commands.find(
      (row) => row.save.command.mutationId === command.mutationId,
    );
    if (previous) {
      if(previous.resolutionId) localConflict('This saved change was resolved. Reopen the record before making a new change.');
      if (
        previous.save.command.operation !== code ||
        previous.save.command.resourceId !== id ||
        previous.save.command.relatedId !== relatedId ||
        C.canonicalJson(previous.save.command.payload) !== C.canonicalJson(command.payload)
      )
        localConflict("Retry identity is already bound to a different command.");
      return C.commandResponseValidators[code].parse(previous.save.result);
    }
    const save=planWorkspaceCommand(state, command);
    const result=C.commandResponseValidators[code].parse(save.result);
    options.commit(save);
    return result;
  };
  if (area === "cashBank") {
    if (operation !== "createEntry") return readLocalCashBank(model(), operation, args);
    const request = C.createCashBankEntrySchema.parse(args[0]);
    return apply("cash-bank.entry", request.id, request);
  }
  if (area === "quotations") {
    const state = model();
    const write = localQuotationCommand(state, C.quotationWorkspaceOperationSchema.parse(operation), args);
    if (!write) return readLocalQuotations(state, operation, args);
    return apply(write.code, write.id, write.payload);
  }
  if (area === "staff") {
    if (!Array.isArray(args) || args.length > 3) localInvalid("Invalid workspace arguments.");
    const state = new LocalWorkspaceModel(options.read(), scope, options.now, options.newId);
    const write = localStaffCommand(state, C.staffWorkspaceOperationSchema.parse(operation), args);
    if (!write) return readLocalStaff(state, operation, args);
    return apply(write.code, write.id, write.payload);
  }
  if (area === "inventory" && operation === "createItem") {
    const request = C.createItemSchema.parse(args[0]);
    request.mutationId ??= request.id;
    const batch = args[1] == null ? undefined : C.itemBatchMutationSchema.parse(args[1]);
    const openings =
      args[2] == null
        ? []
        : (Array.isArray(args[2]) ? args[2] : localInvalid("Choose opening allocations.")).map(
            (row) => C.openingStockSchema.parse(row),
          );
    if (
      (batch && (batch.action !== "save" || batch.itemId !== request.id)) ||
      openings.some((row) => row.itemId !== request.id)
    )
      localInvalid("Opening stock must belong to this item.");
    apply("item.create", request.id, request);
    if (batch) apply("batch.mutate", request.id, batch);
    for (const opening of openings) apply("stock.opening", request.id, opening);
    return undefined;
  }
  if (permission !== "workspace.read" && permission !== "party-bank.read") {
    const code = permission as C.LocalCommand["operation"];
    const creates = code.endsWith(".create");
    const global =
      code === "business.patch" || code === "item-settings.patch" || code === "stock.transfer";
    const body =
      global && code !== "business.patch"
        ? args[0]
        : creates ||
            code.startsWith("stock.") ||
            code === "batch.mutate" ||
            code === "serial.opening"
          ? args[0]
          : code.includes("-party")
            ? args[2]
            : args[1];
    if (!body || typeof body !== "object" || Array.isArray(body))
      localInvalid("Supply a mutation request.");
    const raw = { ...body } as Record<string, unknown>;
    if (
      raw.mutationId === undefined &&
      ["item.update", "item.delete", "item.restore"].includes(code)
    ) {
      const prior = options.read().commands.find(
        (entry) =>
          entry.save.command.operation === code &&
          entry.save.command.resourceId === args[0] &&
          C.canonicalJson(entry.save.command.payload) ===
            C.canonicalJson(
              C.localCommandValidators[code].parse({
                ...raw,
                mutationId: entry.save.command.mutationId,
              }),
            ),
      );
      if (prior) raw.mutationId = prior.save.command.mutationId;
    }
    raw.mutationId ??= options.newId();
    const payload = C.localCommandValidators[code].parse(raw);
    const previous = options
      .read()
      .commands.find((entry) => entry.save.command.mutationId === payload.mutationId);
    const id = global
      ? scope.businessId
      : creates
        ? "id" in payload
          ? (payload.id ?? previous?.save.command.resourceId ?? options.newId())
          : payload.mutationId
        : "itemId" in payload
          ? payload.itemId
          : C.godownIdSchema.parse(args[0]);
    if (code === "business.patch" && args[0] !== scope.businessId)
      localInvalid("Select this business before saving.");
    if (
      (operation === "convertToBatch" && (payload as C.ItemBatchMutation).action !== "convert") ||
      (operation === "transferBatch" && (payload as C.ItemBatchMutation).action !== "transfer")
    )
      localInvalid("Choose the matching batch operation.");
    return apply(
      code,
      C.godownIdSchema.parse(id),
      payload,
      code.includes("-party") ? C.uuidSchema.parse(args[1]) : undefined,
    );
  }
  const state = model();
  if (area === 'financials') return readLocalFinancials(state, operation, args);
  if (area === "business") {
    if (operation === "businessProfile") {
      if (args[0] !== scope.businessId) localInvalid("Select this business first.");
      return { business: state.get("business", scope.businessId, C.businessProfileSchema) };
    }
    return state.get("business-catalogs", scope.businessId, C.businessCatalogsResponseSchema);
  }
  return area === "parties"
    ? readLocalParties(state, operation, args)
    : readLocalInventory(state, operation, args);
}

/** Validated planner shared by normal local saves and explicitly reviewed recovery. */
export function planWorkspaceCommand(model: LocalWorkspaceModel, command: C.LocalCommand): C.LocalSave {
    const code=command.operation, id=command.resourceId, relatedId=command.relatedId;
    let save: C.LocalSave;
    if(C.isFinancialCommand(code))save=planLocalFinancialCommand(model,command);
    else if (C.isCashBankCommand(code)) save = planLocalCashBank(model, id, command.payload);
    else if (C.isQuotationCommand(code))
      save = planLocalQuotation(model, code as (typeof C.quotationCommandOperations)[number], id, command.payload);
    else if (C.isStaffCommand(code))
      save = planLocalStaff(model, code as (typeof C.staffCommandOperations)[number], id, command.payload);
    else if (code.startsWith("party")) save = planLocalParty(model, code, id, command.payload);
    else if (code.startsWith("stock.") || code === "batch.mutate" || code === "serial.opening")
      save = planLocalStock(model, code, id, command.payload);
    else if (code === "business.patch") {
      const request = C.patchBusinessSchema.parse(command.payload);
      const old = model.get("business", id, C.businessProfileSchema);
      model.version(old.version, request.baseVersion);
      const business = C.businessProfileSchema.parse({
        ...old,
        ...request.changes,
        version: old.version + 1,
        updatedAt: model.now,
        updatedByUserId: model.scope.userId,
      });
      const issue = C.businessRegistrationIssue(business);
      if (issue) localInvalid(issue);
      save = model.command(code, id, request, [model.record("business", id, business)], [], [], {
        business,
      });
    } else save = planLocalItem(model, code, id, command.payload, relatedId);
    C.commandResponseValidators[code].parse(save.result);
    return save;

}
