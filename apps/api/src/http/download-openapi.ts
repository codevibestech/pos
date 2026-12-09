import { z } from 'zod';
import type { OpenAPIRegistry } from '@asteasolutions/zod-to-openapi';
import { apiRoutes, openApiPath, startDownloadSchema, downloadManifestSchema, downloadPageSchema, downloadPageQuerySchema,
  localRecordSchema, localRecordValidators, downloadEntrySchema, downloadDatasetsForCapabilities, DOWNLOAD_PAGE_SIZE, errorResponseSchema,
  uuidSchema, businessCatalogs, defaultItemSettingsValues } from '@pos/contracts';

const businessId = '01900000-0000-7000-8000-000000000001';
const userId = '01900000-0000-7000-8000-000000000002';
const deviceId = '01900000-0000-7000-8000-000000000003';
const id = '01900000-0000-7000-8000-000000000004';
const time = '2026-12-07T00:00:00.000Z';
const record = (entity: string, recordId: string, version: number, value: unknown) => downloadEntrySchema.parse({ kind: 'record', record: { entity, recordId, version, value } });
export const downloadExampleEntries = [
  record('business', businessId, 1, { id: businessId, name: 'Example business', phone: null, email: null, billingAddress: null,
    stateCode: 29, pincode: null, city: null, gstRegistered: null, gstin: null, panNumber: null, businessTypes: [], industryType: null,
    registrationType: null, customFields: [], version: 1, updatedAt: time, updatedByUserId: userId }),
  record('business-catalogs', businessId, 1, businessCatalogs),
  record('item-settings', businessId, 0, { businessId, version: 0, updatedAt: null, updatedByUserId: null, values: defaultItemSettingsValues() }),
  record('godown', 'main', 1, { id: 'main', name: 'Main Godown', address: null, version: 1, archived: false }),
];
export const downloadExampleManifest = downloadManifestSchema.parse({ id, baseCursor: null, formatVersion: 1, userId, businessId, deviceId, role: 'owner',
  membershipSessionVersion: 1, mode: 'bootstrap', headSeq: 1, datasets: downloadDatasetsForCapabilities(), rowCount: 4, createdAt: time, expiresAt: '2026-12-08T00:00:00.000Z' });

export function registerDownloadPaths(registry: OpenAPIRegistry) {
  // Expand the same runtime validators so Swagger shows each record.value rather than an unconstrained JSON field.
  const records = Object.entries(localRecordValidators).map(([entity, value]) => localRecordSchema.innerType().extend({ entity: z.literal(entity), value }));
  const wireRecord = z.discriminatedUnion('entity', [records[0]!, ...records.slice(1)]);
  const wireEntry = z.union([downloadEntrySchema.options[0].extend({ record: wireRecord }), downloadEntrySchema.options[1], downloadEntrySchema.options[2]]);
  const page = downloadPageSchema.innerType().extend({ entries: z.array(wireEntry).max(DOWNLOAD_PAGE_SIZE) });
  registry.register('WorkspaceDownloadManifest', downloadManifestSchema);
  registry.register('WorkspaceDownloadEntry', wireEntry);
  const failures = {
    400: { description: 'validation_failed or invalid_download_offset: unsupported schema, malformed/unknown fields or an offset other than a returned page boundary. Correct input; no source business change occurs.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'invalid_download_offset', message: 'Use the nextOffset returned by the preceding page.' } } } } },
    401: { description: 'unauthorized: refresh/sign in through the normal secure session flow.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'unauthorized', message: 'Invalid or expired token' } } } } },
    403: { description: 'business_required, membership_revoked, forbidden or download_device_required: choose an authorized business and register its device. Lock cached authorization after a known access denial; retain pending commands.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'download_device_required', message: 'Register this business device before downloading a workspace.' } } } } },
    404: { description: 'not_found: download, business, or matching actor/device capability unavailable. Do not use another actor/device ID to recover it.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'not_found', message: 'Download not found' } } } } },
    409: { description: 'download_scope_changed: role/membership epoch changed; discard staged pages and bootstrap again under current authorization. conflict: requestId reused with a different cursor or provenance capability; keep each persisted request identity bound to its original body.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'download_scope_changed', message: 'Workspace authorization changed. Start a fresh bootstrap.' } } } } },
    410: { description: 'download_expired or download_cursor_expired: pages expired after 24 hours, cursor metadata expired after 30 days, feed history has a gap/reset, or the provenance capability changed. Discard only staged pages/cursor, then use a new requestId and cursor:null; retain pending work.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'download_cursor_expired', message: 'Workspace cursor expired. Start a fresh bootstrap.' } } } } },
    503: { description: 'database_unavailable or download_retry (concurrent capture/serialization): keep the request identity/page position and retry; do not acknowledge or move the local cursor.', content: { 'application/json': { schema: errorResponseSchema, example: { error: { code: 'download_retry', message: 'The workspace changed during capture. Retry the original download request.' } } } } },
  };
  registry.registerPath({ method: 'post', path: openApiPath(apiRoutes.sync, 'downloads'), tags: ['sync'], security: [{ bearerAuth: [] }],
    summary: 'Capture a consistent resumable workspace bootstrap or incremental refresh',
    description: 'Requires live selected-business membership and a registered session device. Persist requestId before calling. Financial-v1 desktop adapters send includeFinancials:true to add public business bank metadata (including archived accounts), full invoice settings with logical defaults, this registered device series, and immutable accepted issued snapshots. Omit it to retain legacy datasets and manifests without this field. Staff-v1 desktop adapters send includeStaff:true to add the staff, staff-attendance and staff-settings datasets: payroll directory rows, every saved attendance day (recordId staffId/YYYY-MM-DD) and the business Staff settings. Only owners receive their rows; other roles receive these datasets empty. Staff, attendance and settings writes and Manage Users membership changes invalidate them. Quotation-v1 desktop adapters send includeQuotations:true to add the quotation dataset: every manual quotation with its full version history (GET /quotations/{quotationId} shape), for every member. Quotation writes invalidate it. Switching any capability requires a new requestId and cursor:null; old cursors return 410. New desktop adapters send includeItemProvenance:true to hydrate legacy invoice itemIds. Omit it for the original response shape. This choice is bound to replay and cursor identity; changing it requires a new requestId and cursor:null. cursor:null captures every included dataset, archived records, defaults and complete historical stock/party accounting facts. A previous fully committed download ID captures whole datasets invalidated after its server sequence, including private Party bank hydration for owners; other roles receive no bank values. Unknown invalidations conservatively refresh all datasets. All source reads and the feed watermark share one repeatable-read transaction. Returned datasets are authoritative confirmed replacements: absence removes a stale master record, archived records retain tombstones, and immutable history cannot disappear/change. Never erase pending commands/overlays/effects. This creates download metadata only, no business mutation or sync event. Retry the same body after a lost response. Fetch pages, stage them encrypted and atomically publish only after rowCount entries; only then save id as the next cursor and mark bootstrap complete. Page payload lives 24 hours; cursor metadata lives 30 days. Existing GET /sync/pull remains compatible and uses a different numeric cursor.',
    request: { body: { required: true, content: { 'application/json': { schema: startDownloadSchema, examples: {
      bootstrap: { value: { requestId: id, cursor: null, formatVersion: 1 } },
      financial: {summary:'Financial-v1 bootstrap',value:{requestId:id,cursor:null,formatVersion:1,includeFinancials:true,includeItemProvenance:true}},
      staff: {summary:'Staff-v1 bootstrap',value:{requestId:id,cursor:null,formatVersion:1,includeFinancials:true,includeItemProvenance:true,includeStaff:true}},
      provenance: { summary: 'New adapter requests legacy item identities', value: { requestId: id, cursor: null, formatVersion: 1, includeItemProvenance: true } },
      incremental: { value: { requestId: '01900000-0000-7000-8000-000000000005', cursor: id, formatVersion: 1 } },
    } } } } },
    responses: { 200: { description: 'Immutable manifest for this request. Cache-Control:no-store. id is the download ID and becomes the opaque cursor only after complete local publication; baseCursor is the requested prior cursor. userId/businessId/deviceId/role/membershipSessionVersion bind authorization. includeItemProvenance, includeFinancials, includeStaff and includeQuotations are echoed only as true when requested. Financial device-series nextByYear maps four-digit financial-year tags to the next unused registered-device INV serial, and does not reserve a number. Local SQLite must take the maximum of this baseline and immutable locally consumed numbers. formatVersion is the supported payload version. mode is bootstrap or incremental. headSeq is an internal numeric feed watermark, never the new cursor. datasets names complete replacement sets (including empty sets). rowCount counts entries across all pages. createdAt/expiresAt are server UTC ISO timestamps; expiry does not extend on retries.', content: { 'application/json': { schema: downloadManifestSchema, examples: {
      bootstrap: { value: downloadExampleManifest },
      financial: {summary:'Financial-v1 manifest',value:{...downloadExampleManifest,includeFinancials:true,includeItemProvenance:true,datasets:downloadDatasetsForCapabilities(true)}},
      staff: {summary:'Staff-v1 manifest',value:{...downloadExampleManifest,includeFinancials:true,includeItemProvenance:true,includeStaff:true,datasets:downloadDatasetsForCapabilities(true,true)}},
      provenance: { summary: 'New adapter with opted-in legacy item provenance', value: { ...downloadExampleManifest, includeItemProvenance: true } },
      unchanged: { value: { ...downloadExampleManifest, id: '01900000-0000-7000-8000-000000000005', baseCursor: id, mode: 'incremental', datasets: [], rowCount: 0 } },
      member: { summary: 'Read-only member: same public datasets, no private bank entries', value: { ...downloadExampleManifest, role: 'staff' } },
    } } } }, ...failures },
  });
  registry.registerPath({ method: 'get', path: openApiPath(apiRoutes.sync, 'downloadPage'), tags: ['sync'], security: [{ bearerAuth: [] }],
    summary: 'Read the next stable workspace download page',
    description: 'Use the manifest id and offset:0 first, then exactly nextOffset until null. No query fields besides offset. At most 200 entries per page; retries return the same rows even if source data changes. Every request rechecks current tenant, actor, device, role and membership epoch. Entries are record envelopes (entity, recordId, version, typed value), stock facts or party ledger facts; Components shows the exact schemas. Quantities are integer thousandths, amounts integer paise, rates integer basis points. No current balances, running balances, settled totals or stock totals are downloaded. source party-opening distinguishes original openings from ledger facts so they count once. Legacy unknown invoice issue dates remain null. Stage the page and received position together. Publish every declared dataset and the opaque cursor together only after all pages; do not alter pending edits. This endpoint is read-only.',
    request: { params: z.object({ downloadId: uuidSchema.describe('Manifest id returned by POST /sync/downloads.') }), query: downloadPageQuerySchema },
    responses: { 200: { description: 'downloadId identifies the manifest; offset is this zero-based row position; entries are the ordered typed records/facts; nextOffset is the next zero-based position or null when finished. An empty download still returns one empty final page. Cache-Control:no-store.', content: { 'application/json': { schema: page, examples: {
      bootstrap: { value: { downloadId: id, offset: 0, entries: downloadExampleEntries, nextOffset: null } },
      empty: { value: { downloadId: '01900000-0000-7000-8000-000000000005', offset: 0, entries: [], nextOffset: null } },
      stock: { value: { downloadId: id, offset: 0, entries: [{ kind: 'stock', value: { id: deviceId, itemId: userId, godownId: 'main', qtyMilli: 1000, date: '2025-04-01', createdAt: time, reason: 'opening', refId: null, note: null } }], nextOffset: null } },
    } } } }, ...failures },
  });
}
