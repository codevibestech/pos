import { z } from 'zod';
import { uuidSchema } from './primitives.ts';
import { roleSchema } from './roles.ts';
import { localRecordEntitySchema, localRecordSchema, localLedgerFactSchema } from './local-storage.ts';
import { stockMovementSchema } from './inventory.ts';

export const DOWNLOAD_FORMAT_VERSION = 1;
export const DOWNLOAD_PAGE_SIZE = 200;
export const financialDownloadDatasets = ['bank-account','invoice-settings','device-series','financial-issue'] as const;
export const downloadDatasetSchema = z.enum([...localRecordEntitySchema.options, 'stock', 'ledger']);
/** Staff-v1 records: owner-only payroll directory, attendance days and settings. Opt-in for older clients. */
export const staffDownloadDatasets = ['staff','staff-attendance','staff-settings'] as const;
/** Quotation-v1: manual quotations with their version history. Opt-in for older clients. */
export const quotationDownloadDatasets = ['quotation'] as const;
/** Cash-bank-v1: owner-only Cash & Bank entries. Needs financial-v1 for bank accounts and documents. */
export const cashBankDownloadDatasets = ['cash-bank-entry'] as const;
export function downloadDatasetsForCapabilities(financial=false, staff=false, quotation=false, cashBank=false): DownloadDataset[] {
 return downloadDatasetSchema.options.filter(dataset=>(financial || !financialDownloadDatasets.some(value=>value===dataset)) &&
   (staff || !staffDownloadDatasets.some(value=>value===dataset)) && (quotation || !quotationDownloadDatasets.some(value=>value===dataset)) &&
   (cashBank || !cashBankDownloadDatasets.some(value=>value===dataset)));
}
export type DownloadDataset = z.infer<typeof downloadDatasetSchema>;
export function downloadDatasetsForEvents(entities: string[], financial=false, staff=false, quotation=false, cashBank=false): DownloadDataset[] {
  const full = downloadDatasetsForCapabilities(financial, staff, quotation, cashBank);
  return [...new Set(entities.flatMap((entity): DownloadDataset[] => {
    if (['transaction', 'transaction-cancellation', 'invoice-revision', 'payment-allocation', 'invoice'].includes(entity))
      return ['transaction', 'transaction-revision', 'transaction-cancellation', 'payment-allocation', 'legacy-invoice', 'ledger', 'stock', ...(financial ? ['financial-issue','device-series'] as const:[])];
    if(entity==='financial-issue')return financial?['financial-issue','device-series']:[];
    if(entity==='bank-account')return financial?['bank-account']:[];
    if(entity==='invoice-settings')return financial?['invoice-settings']:[];
    if (entity === 'party') return ['party', 'party-bank', 'ledger'];
    if (staffDownloadDatasets.some(value=>value===entity)) return staff ? [entity as DownloadDataset] : [];
    if (entity === 'quotation') return quotation ? ['quotation'] : [];
    if (entity === 'cash-bank-entry') return cashBank ? ['cash-bank-entry'] : [];
    if (entity === 'item') return ['item', 'item-pricing'];
    if (entity === 'stock-movement') return ['stock'];
    return full.includes(entity as DownloadDataset) ? [entity as DownloadDataset] : full;
  }))];
}
export const downloadEntrySchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('record'), record: localRecordSchema }).strict(),
  z.object({ kind: z.literal('stock'), value: stockMovementSchema }).strict(),
  z.object({ kind: z.literal('ledger'), value: localLedgerFactSchema }).strict(),
]);
export type DownloadEntry = z.infer<typeof downloadEntrySchema>;
export function downloadEntryIdentity(entry: DownloadEntry) {
  return entry.kind === 'record' ? { dataset: entry.record.entity, id: entry.record.recordId }
    : { dataset: entry.kind, id: entry.value.id };
}
export const startDownloadSchema = z.object({
  requestId: uuidSchema.describe('Persistent UUID for this download; retry the same body after a lost response.'),
  cursor: uuidSchema.nullable().describe('Last fully committed download ID, or null for complete bootstrap.'),
  formatVersion: z.literal(DOWNLOAD_FORMAT_VERSION).describe('Supported download schema version.'),
  includeFinancials: z.literal(true).optional().describe('Opt in to financial-v1 bank/settings/device-series/issued snapshots. Omit to keep legacy datasets; changing capability requires a new capture and bootstrap.'),
  includeItemProvenance: z.literal(true).optional().describe('New desktop adapters send true to include legacy invoice itemIds. Omit to preserve the original download shape. Bind this choice to requestId; changing it requires a fresh capture/cursor.'),
  includeCashBank: z.literal(true).optional().describe('Opt in to cash-bank-v1 Cash & Bank entries (cash opening, opening corrections, add/reduce money, transfers). Requires includeFinancials. Only owners receive rows; other roles receive the dataset empty. Changing capability requires a new capture and bootstrap.'),
  includeQuotations: z.literal(true).optional().describe('Opt in to quotation-v1 quotation records (every manual quotation with its version history, for all members). Omit to keep the legacy datasets; changing capability requires a new capture and bootstrap.'),
  includeStaff: z.literal(true).optional().describe('Opt in to staff-v1 staff, staff-attendance and staff-settings records. Only owners receive their rows; other roles receive these datasets empty. Omit to keep the legacy datasets; changing capability requires a new capture and bootstrap.'),
}).strict();
export const downloadManifestSchema = z.object({
  id: uuidSchema, baseCursor: uuidSchema.nullable(), formatVersion: z.literal(DOWNLOAD_FORMAT_VERSION),
  userId: uuidSchema, businessId: uuidSchema, deviceId: uuidSchema, role: roleSchema,
  membershipSessionVersion: z.number().int().safe().positive(),
  mode: z.enum(['bootstrap', 'incremental']), headSeq: z.number().int().safe().nonnegative(),
  datasets: z.array(downloadDatasetSchema).max(downloadDatasetSchema.options.length),
  rowCount: z.number().int().safe().nonnegative(), createdAt: z.string().datetime(), expiresAt: z.string().datetime(),
  includeItemProvenance: z.literal(true).optional(),
  includeFinancials: z.literal(true).optional(),
  includeStaff: z.literal(true).optional(),
  includeQuotations: z.literal(true).optional(),
  includeCashBank: z.literal(true).optional(),
}).strict().superRefine((value, ctx) => {
  const full = downloadDatasetsForCapabilities(Boolean(value.includeFinancials), Boolean(value.includeStaff), Boolean(value.includeQuotations), Boolean(value.includeCashBank));
  if ((!value.includeFinancials && value.datasets.some(dataset=>financialDownloadDatasets.some(value=>value===dataset))) ||
      (!value.includeStaff && value.datasets.some(dataset=>staffDownloadDatasets.some(value=>value===dataset))) ||
      (!value.includeQuotations && value.datasets.includes('quotation')) || (!value.includeCashBank && value.datasets.includes('cash-bank-entry')) || new Set(value.datasets).size !== value.datasets.length || (value.mode === 'bootstrap') !== (value.baseCursor === null) ||
      (value.mode === 'bootstrap' && (value.datasets.length !== full.length || full.some(dataset=>!value.datasets.includes(dataset)))))
    ctx.addIssue({ code: 'custom', message: 'Invalid download replacement manifest' });
});
export type DownloadManifest = z.infer<typeof downloadManifestSchema>;
export const downloadPageQuerySchema = z.object({ offset: z.coerce.number().int().safe().nonnegative().default(0) }).strict();
export const downloadPageSchema = z.object({
  downloadId: uuidSchema, offset: z.number().int().safe().nonnegative(),
  entries: z.array(downloadEntrySchema).max(DOWNLOAD_PAGE_SIZE), nextOffset: z.number().int().safe().nonnegative().nullable(),
}).strict().superRefine((value, ctx) => {
  if (value.nextOffset !== null && (value.entries.length === 0 || value.nextOffset !== value.offset + value.entries.length))
    ctx.addIssue({ code: 'custom', message: 'Invalid download page progress' });
});
export type DownloadPage = z.infer<typeof downloadPageSchema>;
export const downloadProgressSchema = z.object({
  request: startDownloadSchema, manifest: downloadManifestSchema.nullable(), received: z.number().int().safe().nonnegative(),
}).strict();
export type DownloadProgress = z.infer<typeof downloadProgressSchema>;
export const downloadStateSchema = z.object({ cursor: uuidSchema.nullable(), pending: downloadProgressSchema.nullable() }).strict();
export type DownloadState = z.infer<typeof downloadStateSchema>;
