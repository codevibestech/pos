import * as C from "@pos/contracts";
import { executeLocalWorkspace } from "../workspace-local.ts";

export function financialTestFixture(randomUUID: () => string) {
  const scope = { userId: randomUUID(), businessId: randomUUID() };
  const data: C.LocalWorkspaceData = { records: [], stock: [], ledger: [], commands: [] };
  const now = "2026-12-08T10:00:00.000Z";
  const add = (entity: C.LocalRecord["entity"], id: string, value: unknown, version = 0) =>
    data.records.push(C.localRecordSchema.parse({ entity, recordId: id, value, version }));
  add(
    "godown",
    "main",
    { id: "main", name: "Main Godown", address: null, version: 1, archived: false },
    1,
  );
  add("item-settings", scope.businessId, {
    businessId: scope.businessId,
    version: 0,
    updatedAt: null,
    updatedByUserId: null,
    values: C.defaultItemSettingsValues(),
  });
  add("business-catalogs", scope.businessId, C.businessCatalogs, C.businessCatalogs.version);
  add(
    "business",
    scope.businessId,
    {
      id: scope.businessId,
      name: "Synthetic business",
      phone: null,
      email: null,
      billingAddress: null,
      stateCode: 29,
      pincode: null,
      city: null,
      gstRegistered: false,
      gstin: null,
      panNumber: null,
      businessTypes: [],
      industryType: null,
      registrationType: null,
      customFields: [],
      version: 1,
      updatedAt: now,
      updatedByUserId: null,
    },
    1,
  );
  const run = (
    area: "parties" | "inventory" | "business" | "financials",
    operation: string,
    args: unknown[] = [],
  ) =>
    executeLocalWorkspace({
      area,
      operation,
      args,
      scope,
      now,
      newId: randomUUID,
      read: () => data,
      commit: (save) => {
        data.commands.push({ save, status: "pending", reconciled: false });
      },
    });
  const item = (extra: Record<string, unknown> = {}) => {
    const id = randomUUID();
    run("inventory", "createItem", [{ id, name: "Rice", salePricePaise: 101, ...extra }]);
    return id;
  };
  add("invoice-settings", scope.businessId, {
    businessId: scope.businessId,
    schemaVersion: 1,
    version: 0,
    updatedAt: null,
    updatedByUserId: null,
    values: C.defaultInvoiceSettingsValues(),
    bankAccountId: null,
    paymentQrBankAccountId: null,
    signatureAsset: null,
  });
  const partyId = randomUUID();
  run("parties", "create", [
    { id: partyId, mutationId: randomUUID(), name: "Synthetic buyer", stateCode: 29 },
  ]);
  return { scope, data, run, add, item, now, partyId };
}
