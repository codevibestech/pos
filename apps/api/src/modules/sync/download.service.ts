import { and, asc, count, eq, gt, gte, inArray, lt, lte } from 'drizzle-orm';
import { DOWNLOAD_PAGE_SIZE, downloadDatasetsForCapabilities, downloadDatasetsForEvents, downloadManifestSchema, downloadPageSchema, startDownloadSchema } from '@pos/contracts';
import type { Tx } from '../../db/client.ts';
import { withTenant } from '../../db/tenant.ts';
import { workspaceDownloads, workspaceDownloadRows } from '../../db/schema/workspace-downloads.ts';
import { syncCounters, syncLog } from '../../db/schema/sync.ts';
import { devices } from '../../db/schema/businesses.ts';
import { lockManagedBusiness, requireCurrentMember } from '../../db/queries/manage-users.ts';
import type { RequestContext } from '../../http/context.ts';
import { AppError, conflict, notFound } from '../../http/errors.ts';
import { readDownloadEntries } from './download-data.ts';


async function authorize(tx: Tx, ctx: RequestContext) {
  await lockManagedBusiness(tx, ctx.businessId, false);
  const member = await requireCurrentMember(tx, ctx);
  if (member.sessionVersion !== ctx.membershipSessionVersion) throw new AppError(403, 'membership_revoked', 'Business access changed. Sign in again.');
  const [device] = await tx.select({ id: devices.id }).from(devices).where(and(eq(devices.businessId, ctx.businessId), eq(devices.id, ctx.deviceId ?? '00000000-0000-0000-0000-000000000000')));
  if (!device) throw new AppError(403, 'download_device_required', 'Register this business device before downloading a workspace.');
  return { ...ctx, role: member.role, deviceId: device.id, membershipSessionVersion: member.sessionVersion };
}
function checkOwner(row: typeof workspaceDownloads.$inferSelect, ctx: Awaited<ReturnType<typeof authorize>>) {
  if (row.userId !== ctx.userId || row.deviceId !== ctx.deviceId) throw notFound('Download not found');
  if (row.role !== ctx.role || row.membershipSessionVersion !== ctx.membershipSessionVersion)
    throw new AppError(409, 'download_scope_changed', 'Workspace authorization changed. Start a fresh bootstrap.');
}
export async function startDownload(ctx: RequestContext, input: unknown) {
  const request = startDownloadSchema.parse(input);
  // Cash & Bank rows refer to financial-v1 bank accounts and documents.
  if (request.includeCashBank && !request.includeFinancials) throw new AppError(400, 'bad_request', 'includeCashBank requires includeFinancials.');
  return withTenant(ctx.businessId, async tx => {
    const identity = await authorize(tx, ctx); const now = new Date();
    const [existing] = await tx.select().from(workspaceDownloads).where(eq(workspaceDownloads.id, request.requestId));
    if (existing) {
      checkOwner(existing, identity);
      if (existing.baseCursor !== request.cursor || (Boolean(existing.manifest.includeItemProvenance) !== Boolean(request.includeItemProvenance) || Boolean(existing.manifest.includeFinancials)!==Boolean(request.includeFinancials) || Boolean(existing.manifest.includeStaff)!==Boolean(request.includeStaff) || Boolean(existing.manifest.includeQuotations)!==Boolean(request.includeQuotations) || Boolean(existing.manifest.includeCashBank)!==Boolean(request.includeCashBank))) throw conflict('Download request identity was reused with different input.');
      if (existing.expiresAt <= now) throw new AppError(410, 'download_expired', 'Download expired. Start a new bootstrap.');
      return downloadManifestSchema.parse(existing.manifest);
    }
    let since = 0;
    if (request.cursor) {
      const [base] = await tx.select().from(workspaceDownloads).where(eq(workspaceDownloads.id, request.cursor));
      if (!base || base.cursorExpiresAt <= now) throw new AppError(410, 'download_cursor_expired', 'Workspace cursor expired. Start a fresh bootstrap.');
      checkOwner(base, identity); since = base.headSeq;
      if ((Boolean(base.manifest.includeItemProvenance) !== Boolean(request.includeItemProvenance) || Boolean(base.manifest.includeFinancials)!==Boolean(request.includeFinancials) || Boolean(base.manifest.includeStaff)!==Boolean(request.includeStaff) || Boolean(base.manifest.includeQuotations)!==Boolean(request.includeQuotations) || Boolean(base.manifest.includeCashBank)!==Boolean(request.includeCashBank))) throw new AppError(410, 'download_cursor_expired', 'Download capabilities changed. Start a fresh bootstrap.');
    }
    const [counter] = await tx.select().from(syncCounters).where(eq(syncCounters.businessId, ctx.businessId));
    if (!counter || counter.seq < since) throw new AppError(410, 'download_cursor_expired', 'Workspace feed was reset. Start a fresh bootstrap.');
    let datasets = downloadDatasetsForCapabilities(Boolean(request.includeFinancials), Boolean(request.includeStaff), Boolean(request.includeQuotations), Boolean(request.includeCashBank));
    if (request.cursor) {
      const events = await tx.select({ entity: syncLog.entity, count: count() }).from(syncLog)
        .where(and(gt(syncLog.seq, since), lte(syncLog.seq, counter.seq))).groupBy(syncLog.entity);
      if (events.reduce((total, row) => total + row.count, 0) !== counter.seq - since)
        throw new AppError(410, 'download_cursor_expired', 'Workspace feed history expired. Start a fresh bootstrap.');
      datasets = downloadDatasetsForEvents(events.map(row => row.entity),Boolean(request.includeFinancials),Boolean(request.includeStaff),Boolean(request.includeQuotations),Boolean(request.includeCashBank));
    }
    // shortcut: refresh whole affected datasets; add per-record deltas if large histories make captures expensive.
    const entries = await readDownloadEntries(tx, identity, datasets, request.includeItemProvenance);
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const manifest = downloadManifestSchema.parse({ id: request.requestId, baseCursor: request.cursor, formatVersion: 1,
      userId: ctx.userId, businessId: ctx.businessId, deviceId: identity.deviceId, role: identity.role,
      membershipSessionVersion: identity.membershipSessionVersion, mode: request.cursor ? 'incremental' : 'bootstrap',
      headSeq: counter.seq, datasets, rowCount: entries.length, createdAt: now.toISOString(), expiresAt: expiresAt.toISOString(), ...(request.includeItemProvenance ? {includeItemProvenance:true} : {}),...(request.includeFinancials?{includeFinancials:true}: {}),...(request.includeStaff?{includeStaff:true}: {}),...(request.includeQuotations?{includeQuotations:true}: {}),...(request.includeCashBank?{includeCashBank:true}: {}) });
    const [created] = await tx.insert(workspaceDownloads).values({ id: request.requestId, businessId: ctx.businessId, userId: ctx.userId,
      deviceId: identity.deviceId, role: identity.role, membershipSessionVersion: identity.membershipSessionVersion,
      baseCursor: request.cursor, headSeq: counter.seq, manifest, expiresAt, cursorExpiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    }).onConflictDoNothing().returning({ id: workspaceDownloads.id });
    if (!created) throw new AppError(503, 'download_retry', 'A download with this request identity is being created. Retry the original request.');
    for (let offset = 0; offset < entries.length; offset += DOWNLOAD_PAGE_SIZE)
      await tx.insert(workspaceDownloadRows).values(entries.slice(offset, offset + DOWNLOAD_PAGE_SIZE).map((payload, index) => ({
        businessId: ctx.businessId, downloadId: request.requestId, ordinal: offset + index, payload,
      })));
    // Tenant-local expiry cleanup; active downloads and cursor metadata remain independently usable.
    const expired = await tx.select({ id: workspaceDownloads.id }).from(workspaceDownloads).where(lt(workspaceDownloads.expiresAt, now));
    if (expired.length) await tx.delete(workspaceDownloadRows).where(inArray(workspaceDownloadRows.downloadId, expired.map(row => row.id)));
    await tx.delete(workspaceDownloads).where(lt(workspaceDownloads.cursorExpiresAt, now));
    return manifest;
  }, { isolationLevel: 'repeatable read' }).catch((error: unknown) => {
    let cause = error;
    for (let depth = 0; depth < 5 && cause && typeof cause === 'object'; depth++) {
      if ('code' in cause && ['40001', '40P01'].includes(String(cause.code)))
        throw new AppError(503, 'download_retry', 'The workspace changed during capture. Retry the original download request.');
      cause = 'cause' in cause ? cause.cause : undefined;
    }
    throw error;
  });
}
export function downloadPage(ctx: RequestContext, id: string, offset: number) {
  return withTenant(ctx.businessId, async tx => {
    const identity = await authorize(tx, ctx);
    const [row] = await tx.select().from(workspaceDownloads).where(eq(workspaceDownloads.id, id));
    if (!row) throw notFound('Download not found');
    checkOwner(row, identity);
    if (row.expiresAt <= new Date()) throw new AppError(410, 'download_expired', 'Download expired. Start a new bootstrap.');
    const manifest = downloadManifestSchema.parse(row.manifest);
    if (offset > manifest.rowCount || offset % DOWNLOAD_PAGE_SIZE !== 0) throw new AppError(400, 'invalid_download_offset', 'Use the nextOffset returned by the preceding page.');
    const rows = await tx.select().from(workspaceDownloadRows).where(and(eq(workspaceDownloadRows.downloadId, id),
      gte(workspaceDownloadRows.ordinal, offset), lt(workspaceDownloadRows.ordinal, offset + DOWNLOAD_PAGE_SIZE))).orderBy(asc(workspaceDownloadRows.ordinal));
    const end = Math.min(offset + DOWNLOAD_PAGE_SIZE, manifest.rowCount);
    if (rows.length !== end - offset || rows.some((entry, index) => entry.ordinal !== offset + index)) throw new AppError(410, 'download_expired', 'Download data is incomplete. Start a new bootstrap.');
    return downloadPageSchema.parse({ downloadId: id, offset, entries: rows.map(row => row.payload), nextOffset: end < manifest.rowCount ? end : null });
  });
}
