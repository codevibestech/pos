import { ElectronAPI } from '@electron-toolkit/preload'
import type { DesktopBridge } from '../authBridge'

declare global {
  interface Window {
    electron: ElectronAPI
    api: DesktopBridge
  }
}
