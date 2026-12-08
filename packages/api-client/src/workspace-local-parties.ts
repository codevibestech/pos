import * as C from "@pos/contracts";
import {
  LocalWorkspaceModel,
  localConflict,
  localInvalid,
  localRequired,
} from "./workspace-local-model.ts";

export const localPartyWrites = {
  create: "party.create",
  patch: "party.patch",
  createOpeningEntry: "party.opening",
  archive: "party.archive",
  restore: "party.restore",
  setBankDetails: "party.bank",
  createCategory: "party-category.create",
  renameCategory: "party-category.rename",
  archiveCategory: "party-category.archive",
  createField: "party-custom-field.create",
  renameField: "party-custom-field.rename",
  archiveField: "party-custom-field.archive",
} as const satisfies Record<string, C.LocalCommand["operation"]>;

export function planLocalParty(
  model: LocalWorkspaceModel,
  operation: C.LocalCommand["operation"],
  id: string,
  input: unknown,
): C.LocalSave {
  const records: C.LocalRecord[] = [];
  const ledger: C.LocalSave["ledger"] = [];
  const references: string[] = [];
  let result: unknown;
  const save = (entity: C.LocalRecord["entity"], resource: string, value: unknown) =>
    records.push(model.record(entity, resource, value));
  const validateParty = (changes: C.PatchPartyInput["changes"], old?: C.PartyProfile) => {
    if (changes.categoryId) {
      const category = model.get("party-category", changes.categoryId, C.partyDefinitionSchema);
      if (category.archivedAt) localInvalid("Choose an active party category.");
      references.push(category.id);
    }
    for (const field of changes.customValues ?? []) {
      if (
        old?.customValues.some(
          (value) => value.fieldId === field.fieldId && value.value === field.value,
        )
      )
        continue;
      if (model.get("party-custom-field", field.fieldId, C.partyDefinitionSchema).archivedAt)
        localInvalid("Choose an active custom field.");
      references.push(field.fieldId);
    }
    const issue = C.partyDateOfBirthIssue(changes.dateOfBirth, model.today());
    if (issue) localInvalid(issue);
  };
  const opening = (partyId: string, entry: NonNullable<C.PartyProfile["openingEntry"]>) => {
    ledger.push(
      C.localLedgerFactSchema.parse({
        id: entry.id,
        partyId,
        date: entry.asOfDate,
        kind: "opening",
        referenceId: null,
        note: null,
        amountPaise: entry.amountPaise,
        createdAt: entry.createdAt,
        source: "party-opening",
      }),
    );
  };
  if (operation.startsWith("party-category.") || operation.startsWith("party-custom-field.")) {
    const entity = operation.startsWith("party-category.")
      ? "party-category"
      : "party-custom-field";
    const kind = entity === "party-category" ? "category" : "custom-field";
    const creating = operation.endsWith(".create");
    const archiving = operation.endsWith(".archive");
    const request = creating
      ? C.createPartyDefinitionSchema.parse(input)
      : archiving
        ? C.partyMutationSchema.parse(input)
        : C.renamePartyDefinitionSchema.parse(input);
    const old = creating ? undefined : model.get(entity, id, C.partyDefinitionSchema);
    if (old) {
      model.version(old.version, (request as C.PartyMutationInput).baseVersion);
      if (old.archivedAt) localConflict("The definition is archived.");
    }
    const name = "name" in request ? request.name : localRequired(old).name;
    const definitions = model.all(entity, C.partyDefinitionSchema);
    if (
      !archiving &&
      definitions.some(
        (row) => row.id !== id && !row.archivedAt && row.name.toLowerCase() === name.toLowerCase(),
      )
    )
      localConflict("An active definition already uses that name.");
    if (creating && definitions.some((row) => row.id === id))
      localConflict("Definition ID already exists.");
    if (
      creating &&
      kind === "custom-field" &&
      definitions.filter((row) => !row.archivedAt).length >= C.MAX_PARTY_CUSTOM_FIELDS
    )
      localConflict("Active custom-field limit reached.");
    if (
      archiving &&
      kind === "category" &&
      model.all("party", C.partySchema).some((row) => !row.archivedAt && row.categoryId === id)
    )
      localConflict("Clear active party assignments before archiving this category.");
    const definition = C.partyDefinitionSchema.parse({
      ...old,
      id,
      businessId: model.scope.businessId,
      name,
      kind,
      version: (old?.version ?? 0) + 1,
      createdAt: old?.createdAt ?? model.now,
      updatedAt: model.now,
      archivedAt: archiving ? model.now : null,
    });
    save(entity, id, definition);
    result = { definition };
  } else if (operation === "party.create") {
    const { mutationId: _mutationId, openingEntry, ...values } = C.createPartySchema.parse(input);
    if (model.records.has(`party:${id}`)) localConflict("Party ID already exists.");
    validateParty(values);
    const entry = openingEntry
      ? {
          ...openingEntry,
          partyId: id,
          businessId: model.scope.businessId,
          createdAt: model.now,
          createdByUserId: model.scope.userId,
        }
      : null;
    const party = C.partySchema.parse({
      ...values,
      businessId: model.scope.businessId,
      version: 1,
      createdAt: model.now,
      updatedAt: model.now,
      archivedAt: null,
      openingEntry: entry,
    });
    if (entry) opening(id, entry);
    save("party", id, party);
    save("party-bank", id, { partyId: id, version: 1, details: null });
    result = { party };
  } else {
    const old = model.party(id, operation !== "party.restore");
    const payload = C.localCommandValidators[operation].parse(input);
    if (!("baseVersion" in payload)) localInvalid("Expected a versioned party operation.");
    model.version(old.version, payload.baseVersion);
    let party = { ...old, version: old.version + 1, updatedAt: model.now };
    if (operation === "party.patch") {
      const request = C.patchPartySchema.parse(input);
      validateParty(request.changes, old);
      party = C.partySchema.parse({ ...party, ...request.changes });
    } else if (operation === "party.opening") {
      const request = C.createPartyOpeningEntrySchema.parse(input);
      if (old.openingEntry || model.partyHistory(id))
        localConflict("Party already has an opening or accounting history.");
      party.openingEntry = {
        ...request.openingEntry,
        partyId: id,
        businessId: model.scope.businessId,
        createdAt: model.now,
        createdByUserId: model.scope.userId,
      };
      opening(id, party.openingEntry);
    } else if (operation === "party.archive" || operation === "party.restore") {
      const archive = operation === "party.archive";
      if (Boolean(old.archivedAt) === archive)
        localConflict(archive ? "Party is already archived." : "Party is already active.");
      if (archive && (old.openingEntry || model.partyHistory(id)))
        localConflict("Party has accounting history and cannot be archived.");
      party.archivedAt = archive ? model.now : null;
      if (
        !archive &&
        party.categoryId &&
        model.get("party-category", party.categoryId, C.partyDefinitionSchema).archivedAt
      )
        party.categoryId = null;
    } else if (operation === "party.bank") {
      const { details } = C.setPartyBankDetailsSchema.parse(input);
      // Confirmation is input-only and is never retained in the private profile.
      const clean = details
        ? (({ confirmAccountNumber: _confirmation, ...values }) => values)(details)
        : null;
      save("party-bank", id, { partyId: id, version: party.version, details: clean });
      result = { partyId: id, version: party.version, hasBankDetails: clean !== null };
    } else localInvalid("Unsupported party operation.");
    party = C.partySchema.parse(party);
    save("party", id, party);
    result ??= { party };
  }
  return model.command(operation, id, input, records, [], ledger, result, references);
}
