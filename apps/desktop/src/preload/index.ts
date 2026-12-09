import { contextBridge, ipcRenderer } from "electron";
import { electronAPI } from "@electron-toolkit/preload";
import type { DesktopAuthOperations, DesktopAuthResult, DesktopBridge } from "../authBridge";

function invoke<K extends keyof DesktopAuthOperations>(name: K, ...args: Parameters<DesktopAuthOperations[K]>):
  Promise<DesktopAuthResult<Awaited<ReturnType<DesktopAuthOperations[K]>>>> {
  return ipcRenderer.invoke(`pos:auth:${name}`, ...args);
}

const api: DesktopBridge = { storage: {
  request: input => ipcRenderer.invoke('pos:storage:request', input),
  conflict: input => ipcRenderer.invoke('pos:storage:conflict',input),
  observe(listener) {
    const changed = (_event: Electron.IpcRendererEvent, scope: Parameters<typeof listener>[0]) => listener(scope)
    ipcRenderer.on('pos:storage:changed', changed)
    return () => { ipcRenderer.removeListener('pos:storage:changed', changed) }
  },
}, auth: {
  config: () => invoke("config"),
  restore: () => invoke("restore"),
  offlineStatus: () => invoke('offlineStatus'),
  login: (input: Parameters<DesktopAuthOperations["login"]>[0]) => invoke("login", input),
  register: (input: Parameters<DesktopAuthOperations["register"]>[0]) => invoke("register", input),
  requestRegistrationOtp: (phone: string) => invoke("requestRegistrationOtp", phone),
  requestOtp: (phone: string) => invoke("requestOtp", phone),
  verifyOtp: (phone: string, code: string) => invoke("verifyOtp", phone, code),
  switchBusiness: (businessId: string) => invoke("switchBusiness", businessId),
  businessCatalogs: () => invoke("businessCatalogs"),
  businessProfile: (businessId: string) => invoke("businessProfile", businessId),
  saveBusinessProfile: (...args: Parameters<DesktopAuthOperations["saveBusinessProfile"]>) =>
    invoke("saveBusinessProfile", ...args),
  businessCreationDraft: () => invoke("businessCreationDraft"),
  completeBusinessCreation: (input: Parameters<DesktopAuthOperations["completeBusinessCreation"]>[0]) =>
    invoke("completeBusinessCreation", input),
  partyRequest: (...args: Parameters<DesktopAuthOperations["partyRequest"]>) =>
    invoke("partyRequest", ...args),
  inventoryRequest: (...args: Parameters<DesktopAuthOperations["inventoryRequest"]>) =>
    invoke("inventoryRequest", ...args),
  printFinancial: input => invoke('printFinancial',input),
  financialRequest: input => invoke('financialRequest', input),
  staffRequest: input => invoke('staffRequest', input),
  quotationRequest: input => invoke('quotationRequest', input),
  cashBankRequest: input => invoke('cashBankRequest', input),
  onlineStoreRequest: input => invoke('onlineStoreRequest', input),
  refreshMemberships: () => invoke('refreshMemberships'),
  onlineRequest: input => invoke('onlineRequest', input),
  logout: () => invoke("logout"),
} };

// Use `contextBridge` APIs to expose Electron APIs to
// renderer only if context isolation is enabled, otherwise
// just add to the DOM global.
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld("electron", electronAPI);
    contextBridge.exposeInMainWorld("api", api);
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI;
  // @ts-ignore (define in dts)
  window.api = api;
}
