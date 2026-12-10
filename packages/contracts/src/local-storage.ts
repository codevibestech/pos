import { z } from "zod";
import { uuidSchema } from "./primitives.ts";
import {
  partySchema,
  partyDefinitionSchema,
  partyBankDetailsResponseSchema,
  createPartySchema,
  patchPartySchema,
  createPartyOpeningEntrySchema,
  partyMutationSchema,
  setPartyBankDetailsSchema,
  createPartyDefinitionSchema,
  renamePartyDefinitionSchema,
} from "./parties.ts";
import {
  itemSchema,
  itemCategorySchema,
  createItemSchema,
  updateItemSchema,
  deleteItemSchema,
  restoreItemSchema,
  createItemCategorySchema,
  updateItemCategorySchema,
} from "./items.ts";
import {
  godownSchema,
  godownIdSchema,
  stockMovementSchema,
  createGodownSchema,
  patchGodownSchema,
  openingStockSchema,
  adjustStockSchema,
  transferStockSchema,
} from "./inventory.ts";
import {
  businessProfileSchema,
  businessCatalogsResponseSchema,
  patchBusinessSchema,
} from "./businesses.ts";
import { itemSettingsResponseSchema, patchItemSettingsSchema } from "./item-settings.ts";
import {
  itemPricingSchema,
  patchItemPricingSchema,
  putItemPartyPriceSchema,
  deleteItemPartyPriceSchema,
} from "./item-pricing.ts";
import { itemBatchMutationSchema } from "./item-batches.ts";
import { itemSerialOpeningSchema } from "./item-serials.ts";
import { postedTransactionSchema, partyLedgerResponseSchema } from "./transactions.ts";
import { financialCommandRequest, financialCommandValidators, financialIssueSchema, financialSeriesSchema, financialIntentSchema, isFinancialCommand } from './offline-financial.ts';
import { bankAccountSchema } from './bank-accounts.ts';
import { invoiceSettingsSchema } from './invoice-settings.ts';
import { invoiceRevisionFactSchema, cancellationFactSchema, allocationFactSchema, legacyInvoiceFactSchema } from './financial-facts.ts';
import { cashBankEntrySchema, createCashBankEntrySchema } from './cash-bank.ts';
import { cancelQuotationSchema, convertQuotationSchema, offlineCreateQuotationSchema, quotationSchema, updateQuotationSchema } from './quotations.ts';
import { offlineCreateStaffSchema, putStaffSettingsSchema, staffAttendanceCommandSchema, staffAttendanceRecordSchema, staffDayRecordId, staffDayRecordIdSchema, staffMemberSchema, staffSettingsResponseSchema, updateStaffSchema } from './staff.ts';

// Local persistence contracts, not new HTTP endpoints or an offline authorization grant.
export const localWorkspaceScopeSchema = z
  .object({ userId: uuidSchema, businessId: uuidSchema })
  .strict();
export type LocalWorkspaceScope = z.infer<typeof localWorkspaceScopeSchema>;

export const localRecordValidators = {
  'bank-account':bankAccountSchema, 'invoice-settings':invoiceSettingsSchema, 'device-series':financialSeriesSchema, 'financial-issue':financialIssueSchema,
  party: partySchema,
  "party-category": partyDefinitionSchema.refine((value) => value.kind === "category"),
  "party-custom-field": partyDefinitionSchema.refine((value) => value.kind === "custom-field"),
  "party-bank": partyBankDetailsResponseSchema,
  item: itemSchema,
  "item-category": itemCategorySchema,
  godown: godownSchema,
  business: businessProfileSchema,
  "business-catalogs": businessCatalogsResponseSchema,
  "item-settings": itemSettingsResponseSchema.shape.itemSettings,
  "item-pricing": itemPricingSchema,
  transaction: postedTransactionSchema,
  'transaction-revision': invoiceRevisionFactSchema,
  'transaction-cancellation': cancellationFactSchema,
  'payment-allocation': allocationFactSchema,
  'legacy-invoice': legacyInvoiceFactSchema,
  staff: staffMemberSchema,
  'staff-attendance': staffAttendanceRecordSchema,
  'staff-settings': staffSettingsResponseSchema,
  quotation: quotationSchema,
  'cash-bank-entry': cashBankEntrySchema,
} as const;
export const localRecordEntitySchema = z.enum([
  'bank-account', 'invoice-settings', 'device-series', 'financial-issue',
  "party",
  "party-category",
  "party-custom-field",
  "party-bank",
  "item",
  "item-category",
  "godown",
  "business",
  "business-catalogs",
  "item-settings",
  "item-pricing",
  "transaction",
  'transaction-revision',
  'transaction-cancellation',
  'payment-allocation',
  'legacy-invoice',
  'staff',
  'staff-attendance',
  'staff-settings',
  'quotation',
  'cash-bank-entry',
]);
/** Record keys: UUIDs, the main godown, or staffId/date for an attendance day. */
export const localRecordIdSchema = z.union([godownIdSchema, staffDayRecordIdSchema]);
export const localRecordSchema = z
  .object({
    entity: localRecordEntitySchema,
    recordId: localRecordIdSchema,
    version: z.number().int().safe().nonnegative(),
    value: z.unknown(),
  })
  .strict()
  .transform((record, ctx) => {
    const parsed = localRecordValidators[record.entity].safeParse(record.value);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "Invalid local record payload", path: ["value"] });
      return z.NEVER;
    }
    const value = parsed.data;
    if ((record.entity === 'staff-attendance') !== staffDayRecordIdSchema.safeParse(record.recordId).success) {
      ctx.addIssue({ code: "custom", message: "Local record identity/version mismatch" });
      return z.NEVER;
    }
    const identity =
      record.entity === 'staff-attendance' && 'staffId' in value && 'date' in value
        ? staffDayRecordId(value.staffId, value.date)
        :
      "id" in value
        ? value.id
        : "partyId" in value
          ? value.partyId
          : "itemId" in value
            ? value.itemId
            : "businessId" in value
              ? value.businessId
              : record.recordId;
    if (identity !== record.recordId || ("version" in value && value.version !== record.version)) {
      ctx.addIssue({ code: "custom", message: "Local record identity/version mismatch" });
      return z.NEVER;
    }
    return { ...record, value };
  });
export type LocalRecord = z.infer<typeof localRecordSchema>;

export const localCommandValidators = {
  ...financialCommandValidators,
  "party.create": createPartySchema,
  "party.patch": patchPartySchema,
  "party.opening": createPartyOpeningEntrySchema,
  "party.archive": partyMutationSchema,
  "party.restore": partyMutationSchema,
  "party.bank": setPartyBankDetailsSchema,
  "party-category.create": createPartyDefinitionSchema,
  "party-category.rename": renamePartyDefinitionSchema,
  "party-category.archive": partyMutationSchema,
  "party-custom-field.create": createPartyDefinitionSchema,
  "party-custom-field.rename": renamePartyDefinitionSchema,
  "party-custom-field.archive": partyMutationSchema,
  "item.create": createItemSchema,
  "item.update": updateItemSchema,
  "item.delete": deleteItemSchema,
  "item.restore": restoreItemSchema,
  "item-category.create": createItemCategorySchema,
  "item-category.update": updateItemCategorySchema,
  "item-settings.patch": patchItemSettingsSchema,
  "godown.create": createGodownSchema,
  "godown.patch": patchGodownSchema,
  "stock.opening": openingStockSchema,
  "stock.adjust": adjustStockSchema,
  "stock.transfer": transferStockSchema,
  "batch.mutate": itemBatchMutationSchema,
  "serial.opening": itemSerialOpeningSchema,
  "item-pricing.patch": patchItemPricingSchema,
  "item-pricing.put-party": putItemPartyPriceSchema,
  "item-pricing.delete-party": deleteItemPartyPriceSchema,
  "business.patch": patchBusinessSchema,
  "staff.create": offlineCreateStaffSchema,
  "staff.update": updateStaffSchema,
  "staff.attendance": staffAttendanceCommandSchema,
  "staff.settings": putStaffSettingsSchema,
  "quotation.create": offlineCreateQuotationSchema,
  "quotation.update": updateQuotationSchema,
  "quotation.cancel": cancelQuotationSchema,
  "quotation.convert": convertQuotationSchema,
  "cash-bank.entry": createCashBankEntrySchema,
} as const;

export const localCommandOperationSchema = z.enum(Object.keys(localCommandValidators) as [keyof typeof localCommandValidators, ...(keyof typeof localCommandValidators)[]]);

export const localCommandSchema = z
  .object({
    formatVersion: z.literal(1).default(1),
    mutationId: uuidSchema,
    operation: localCommandOperationSchema,
    resourceId: uuidSchema,
    relatedId: uuidSchema.optional(),
    payload: z.unknown(),
    dependsOn: z.array(uuidSchema).max(512).default([]),
  })
  .strict()
  .transform((command, ctx) => {
    const validator = Object.hasOwn(localCommandValidators, command.operation)
      ? localCommandValidators[command.operation]
      : undefined;
    const createWithLocalId = command.operation === 'godown.create' || command.operation === 'item-category.create';
    const parsed = validator?.safeParse(createWithLocalId && command.payload && typeof command.payload === 'object'
      ? { ...command.payload, id: command.resourceId } : command.payload);
    if (
      !parsed?.success ||
      (createWithLocalId && command.payload && typeof command.payload === 'object' && 'id' in command.payload && command.payload.id !== command.resourceId) ||
      parsed.data.mutationId !== command.mutationId ||
      ("id" in parsed.data && !["invoice.revise","transaction.cancel"].includes(command.operation) && parsed.data.id !== command.resourceId) ||
      ("itemId" in parsed.data && parsed.data.itemId !== command.resourceId) ||
      new Set(command.dependsOn).size !== command.dependsOn.length ||
      command.dependsOn.includes(command.mutationId) ||
      (isFinancialCommand(command.operation) && (parsed.data as {issued?:{operation:string}}).issued?.operation!==command.operation) ||
      command.operation.includes("-party") !== Boolean(command.relatedId)
    ) {
      ctx.addIssue({ code: "custom", message: "Invalid local command or retry identity" });
      return z.NEVER;
    }
    if(isFinancialCommand(command.operation)){
      try{financialCommandRequest(command.operation,parsed.data);}catch{ctx.addIssue({code:'custom',message:'Invalid financial request'});return z.NEVER;}
    }
    return { ...command, payload: parsed.data };
  });
export type LocalCommand = z.infer<typeof localCommandSchema>;

// A normalized ledger fact omits the derived running balance. Hydration is Phase 4.
export const localLedgerFactSchema = partyLedgerResponseSchema.shape.entries.element
  .omit({ runningBalancePaise: true })
  .extend({
    partyId: uuidSchema,
    source: z.enum(["party-opening", "ledger"]),
    createdAt: z.string().datetime({ offset: true }),
  });
export const localSaveSchema = z
  .object({
    command: localCommandSchema,
    records: z.array(localRecordSchema).max(1000).default([]),
    stock: z.array(stockMovementSchema).max(50000).default([]),
    ledger: z.array(localLedgerFactSchema).max(200).default([]),
    // Trusted local operation response for exact retry after restart; never renderer input.
    result: z.unknown().optional(),
    financialInput: financialIntentSchema.optional(),
  })
  .strict();
export type LocalSave = z.infer<typeof localSaveSchema>;

export const commandQueueViewSchema = z.object({
  pending: z.number().int().nonnegative(), accepted: z.number().int().nonnegative(),
  conflicts: z.number().int().nonnegative(), rejected: z.number().int().nonnegative(),
  issues: z.array(z.object({ mutationId: uuidSchema, status: z.enum(['conflict', 'rejected']),
    operation: localCommandOperationSchema, message: z.string().max(1000) }).strict()).max(50),
  awaitingDownload: z.number().int().nonnegative().default(0),
  blocked: z.number().int().nonnegative().default(0),
  resolved: z.number().int().nonnegative().default(0),
  records: z.array(z.object({entity:localRecordEntitySchema,recordId:localRecordIdSchema,
    state:z.enum(['pending','blocked','conflict','accepted'])}).strict()).default([]),
}).strict();
export type CommandQueueView = z.infer<typeof commandQueueViewSchema>;

export const localStorageRequestSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("status"), scope: localWorkspaceScopeSchema }).strict(),
  z.object({ operation: z.literal('syncStatus'), scope: localWorkspaceScopeSchema }).strict(),
  z.object({ operation: z.literal('retrySync'), scope: localWorkspaceScopeSchema }).strict(),
  z
    .object({
      operation: z.literal("readRecord"),
      scope: localWorkspaceScopeSchema,
      entity: localRecordEntitySchema,
      recordId: localRecordIdSchema,
    })
    .strict(),
  z.object({ operation: z.literal("backup"), scope: localWorkspaceScopeSchema }).strict(),
  z.object({ operation: z.literal("restore"), scope: localWorkspaceScopeSchema }).strict(),
  z.object({ operation: z.literal("exportRecovery"), scope: localWorkspaceScopeSchema }).strict(),
]);
export type LocalStorageRequest = z.infer<typeof localStorageRequestSchema>;
export const localStorageStatusSchema = z
  .object({
    schemaVersion: z.number().int().nonnegative(),
    pendingCount: z.number().int().nonnegative(),
    conflictCount: z.number().int().nonnegative(),
    bootstrapComplete: z.boolean(),
    requiresOnlineValidation: z.boolean(),
  })
  .strict();
export const localStorageErrorCodeSchema = z.enum([
  "invalid_request",
  "forbidden",
  "storage_full",
  "storage_busy",
  "storage_unavailable",
  "migration_failed",
  "invalid_backup",
  "pending_work",
  "conflict",
  "offline_not_enrolled", "offline_expired", "clock_rollback", "bootstrap_required", "offline_locked", "offline_permission_denied",
]);
export type LocalStorageErrorCode = z.infer<typeof localStorageErrorCodeSchema>;
export const localStorageResultSchema = z.discriminatedUnion("ok", [
  z
    .object({
      ok: z.literal(true),
      value: z.union([
        localStorageStatusSchema,
        commandQueueViewSchema,
        localRecordSchema.nullable(),
        z.object({ cancelled: z.boolean() }).strict(),
      ]),
    })
    .strict(),
  z
    .object({ ok: z.literal(false), code: localStorageErrorCodeSchema, message: z.string() })
    .strict(),
]);
export type LocalStorageResult = z.infer<typeof localStorageResultSchema>;
