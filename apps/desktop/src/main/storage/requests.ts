import { localStorageRequestSchema, type AccountContext, type LocalStorageRequest, type LocalStorageResult } from '@pos/contracts';
import type { DesktopWorkspace } from './workspace.ts';
import { DesktopStorageError, storageFailure } from './errors.ts';

export type StorageAuthorization = <T>(scope: LocalStorageRequest['scope'], work: (identity: AccountContext) => Promise<T>, request?: LocalStorageRequest) => Promise<T>;

export async function runStorageRequest(input: unknown, authorize: StorageAuthorization,
  open: (scope: LocalStorageRequest['scope']) => Promise<DesktopWorkspace>,
  selectFile: (operation: 'backup' | 'restore' | 'exportRecovery') => Promise<string | undefined>,
): Promise<LocalStorageResult> {
  const parsed = localStorageRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: 'invalid_request', message: 'Invalid local storage request.' };
  const request = parsed.data;
  try {
    return await authorize(request.scope, async identity => {
      if (identity.userId !== request.scope.userId || identity.businessId !== request.scope.businessId)
        throw new DesktopStorageError('forbidden', 'Select the authorized account and business first.');
      const privateRead = request.operation === 'readRecord' && request.entity === 'party-bank';
      if ((privateRead || !['status', 'readRecord','syncStatus'].includes(request.operation)) && identity.role !== 'owner')
        throw new DesktopStorageError('forbidden', 'Only the current business owner can access private data or recovery files.');
      const workspace = await open(request.scope);
      try {
        if (request.operation === 'status') return { ok: true, value: workspace.status() };
        if (request.operation === 'syncStatus') { const view=workspace.queueView();return {ok:true,value:identity.role==='owner'?view:{...view,issues:[],records:view.records.filter(row=>row.entity!=='party-bank')}}; }
        if (request.operation === 'retrySync') { workspace.retryPending(); return { ok: true, value: workspace.queueView() }; }
        if (request.operation === 'readRecord') return { ok: true, value: workspace.readRecord(request.entity, request.recordId) };
        const filename = await selectFile(request.operation);
        if (!filename) return { ok: true, value: { cancelled: true } };
        if (request.operation === 'restore') await workspace.restore(filename);
        else await workspace.backup(filename);
        return { ok: true, value: { cancelled: false } };
      } finally { workspace.close(); }
    }, request);
  } catch (error) {
    const failure = storageFailure(error);
    return { ok: false, code: failure.code, message: failure.message };
  }
}
