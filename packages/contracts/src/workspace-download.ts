import { z } from 'zod';
import { uuidSchema } from './primitives.ts';
import { roleSchema } from './roles.ts';
import { localRecordEntitySchema, localRecordSchema, localLedgerFactSchema } from './local-storage.ts';
import { stockMovementSchema } from './inventory.ts';

export const DOWNLOAD_FORMAT_VERSION = 1;
export const DOWNLOAD_PAGE_SIZE = 200;
export const downloadDatasetSchema = z.enum([...localRecordEntitySchema.options, 'stock', 'ledger']);
export type DownloadDataset = z.infer<typeof downloadDatasetSchema>;
export function downloadDatasetsForEvents(entities: string[]): DownloadDataset[] {
  const full = [...downloadDatasetSchema.options];
  return [...new Set(entities.flatMap((entity): DownloadDataset[] => {
    if (['transaction', 'transaction-cancellation', 'invoice-revision', 'payment-allocation', 'invoice'].includes(entity))
      return ['transaction', 'transaction-revision', 'transaction-cancellation', 'payment-allocation', 'legacy-invoice', 'ledger', 'stock'];
    if (entity === 'party') return ['party', 'party-bank', 'ledger'];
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
  includeItemProvenance: z.literal(true).optional().describe('New desktop adapters send true to include legacy invoice itemIds. Omit to preserve the original download shape. Bind this choice to requestId; changing it requires a fresh capture/cursor.'),
}).strict();
export const downloadManifestSchema = z.object({
  id: uuidSchema, baseCursor: uuidSchema.nullable(), formatVersion: z.literal(DOWNLOAD_FORMAT_VERSION),
  userId: uuidSchema, businessId: uuidSchema, deviceId: uuidSchema, role: roleSchema,
  membershipSessionVersion: z.number().int().safe().positive(),
  mode: z.enum(['bootstrap', 'incremental']), headSeq: z.number().int().safe().nonnegative(),
  datasets: z.array(downloadDatasetSchema).max(downloadDatasetSchema.options.length),
  rowCount: z.number().int().safe().nonnegative(), createdAt: z.string().datetime(), expiresAt: z.string().datetime(),
  includeItemProvenance: z.literal(true).optional(),
}).strict().superRefine((value, ctx) => {
  if (new Set(value.datasets).size !== value.datasets.length || (value.mode === 'bootstrap') !== (value.baseCursor === null) ||
      (value.mode === 'bootstrap' && value.datasets.length !== downloadDatasetSchema.options.length))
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
