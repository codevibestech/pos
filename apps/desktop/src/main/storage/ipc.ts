import { dialog, ipcMain } from 'electron';
import { conflictRequestSchema, type ConflictResult, type LocalWorkspaceScope, localStorageResultSchema, type LocalStorageResult } from '@pos/contracts';
import { DesktopWorkspace } from './workspace.ts';
import { desktopProtection } from '../secureStorage.ts';
import { runStorageRequest, type StorageAuthorization } from './requests.ts';

export function registerStorageHandlers(options: { rendererUrl: string; directory: string; baseUrl: string; authorize: StorageAuthorization; onRetry?: () => void;conflict?(input:unknown):Promise<ConflictResult>;onChanged?(scope:LocalWorkspaceScope):void }) {
  ipcMain.handle('pos:storage:conflict',async(event,input:unknown):Promise<ConflictResult>=>{
    const frame=event.senderFrame,request=conflictRequestSchema.safeParse(input);
    if(!frame || frame.parent!==null || frame.url.split('#')[0]!==options.rendererUrl || !request.success || !options.conflict)return {ok:false,message:'Recovery is available only to the authorized POS window.'};
    const result=await options.conflict(request.data);
    if(result.ok && request.data.operation==='apply'){options.onChanged?.(request.data.scope);options.onRetry?.();}
    return result;
  });
  ipcMain.handle('pos:storage:request', async (event, input: unknown) => {
    const frame = event.senderFrame;
    if (!frame || frame.parent !== null || frame.url.split('#')[0] !== options.rendererUrl)
      return { ok: false, code: 'forbidden', message: 'Storage is available only in the POS window.' } satisfies LocalStorageResult;
    const result = await runStorageRequest(input, options.authorize,
      scope => DesktopWorkspace.open({ ...options, scope, protection: desktopProtection }),
      async operation => {
        if (operation === 'restore') {
          const selected = await dialog.showOpenDialog({ title: 'Restore this POS workspace', properties: ['openFile'], filters: [{ name: 'POS recovery database', extensions: ['pos-backup', 'pos-recovery', 'sqlite'] }] });
          return selected.canceled ? undefined : selected.filePaths[0];
        }
        const selected = await dialog.showSaveDialog({ title: operation === 'backup' ? 'Back up this POS workspace' : 'Export pending work and workspace for recovery',
          defaultPath: operation === 'backup' ? 'workspace.pos-backup' : 'workspace.pos-recovery',
          filters: [{ name: 'POS recovery database', extensions: [operation === 'backup' ? 'pos-backup' : 'pos-recovery'] }] });
        return selected.canceled ? undefined : selected.filePath;
      });
    if (result.ok && input && typeof input === 'object' && 'operation' in input && input.operation === 'retrySync') options.onRetry?.();
    return localStorageResultSchema.parse(result);
  });
}
