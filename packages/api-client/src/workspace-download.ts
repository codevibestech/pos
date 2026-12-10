import { DOWNLOAD_FORMAT_VERSION, type DownloadState, type DownloadProgress, type DownloadManifest, type DownloadPage } from '@pos/contracts';

export type WorkspaceDownloadTransport = {
  startDownload(request: DownloadProgress['request']): Promise<DownloadManifest>;
  downloadPage(id: string, offset: number): Promise<DownloadPage>;
};
export type WorkspaceDownloadStore = {
  downloadState(): DownloadState | Promise<DownloadState>;
  prepareDownload(request: DownloadProgress['request']): void | Promise<void>;
  beginDownload(manifest: DownloadManifest): void | Promise<void>;
  stageDownload(page: DownloadPage): void | Promise<void>;
  finishDownload(): void | Promise<void>;
  resetDownload(): void | Promise<void>;
};
/** Platform serializes one network/page-commit step with account switching, then releases its native handles. */
export async function downloadWorkspace(options: {
  newId(): string;
  includeItemProvenance?: true;
  includeFinancials?: true;
  includeStaff?: true;
  includeQuotations?: true;
  includeCashBank?: true;
  step<T>(work: (api: WorkspaceDownloadTransport, store: WorkspaceDownloadStore) => Promise<T>): Promise<T>;
}) {
  let restarted = false;
  while (true) {
    const complete = await options.step(async (api, store) => {
      try {
        let state = await store.downloadState();
        if (!state.pending) { await store.prepareDownload({ requestId: options.newId(), cursor: state.cursor, formatVersion: DOWNLOAD_FORMAT_VERSION, ...(options.includeItemProvenance ? {includeItemProvenance:true as const} : {}), ...(options.includeFinancials ? {includeFinancials:true as const}: {}), ...(options.includeStaff ? {includeStaff:true as const}: {}), ...(options.includeQuotations ? {includeQuotations:true as const}: {}), ...(options.includeCashBank ? {includeCashBank:true as const}: {}) }); state = await store.downloadState(); }
        const progress = state.pending!;
        if (!progress.manifest) { await store.beginDownload(await api.startDownload(progress.request)); return false; }
        if (progress.received > 0 && progress.received === progress.manifest.rowCount) { await store.finishDownload(); return true; }
        const page = await api.downloadPage(progress.manifest.id, progress.received);
        await store.stageDownload(page);
        if (page.nextOffset !== null) return false;
        await store.finishDownload(); return true;
      } catch (error) {
        if (!restarted && error instanceof Error && 'code' in error &&
            ['download_expired', 'download_cursor_expired', 'download_scope_changed'].includes(String(error.code))) {
          await store.resetDownload(); restarted = true; return false;
        }
        throw error;
      }
    });
    if (complete) return;
  }
}
