import { contextBridge, ipcRenderer } from 'electron';

export interface ScanProgressPayload {
  event: 'scan_progress';
  files: number;
  bytes: number;
  current: string;
  seconds: number;
}

const api = {
  invokeEngine: <T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> =>
    ipcRenderer.invoke('engine:invoke', method, params),
  onScanProgress: (callback: (payload: ScanProgressPayload) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: ScanProgressPayload) => callback(data);
    ipcRenderer.on('engine:progress', handler);
    return () => ipcRenderer.removeListener('engine:progress', handler);
  },
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder'),
  pickFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:pickFiles'),
  minimize: (): Promise<void> => ipcRenderer.invoke('window:minimize'),
  toggleMaximize: (): Promise<boolean> => ipcRenderer.invoke('window:toggleMaximize'),
  close: (): Promise<void> => ipcRenderer.invoke('window:close'),
  isMaximized: (): Promise<boolean> => ipcRenderer.invoke('window:isMaximized'),
  getSettings: (): Promise<Record<string, unknown>> => ipcRenderer.invoke('app:getSettings'),
  saveSettings: (settings: Record<string, unknown>): Promise<boolean> => ipcRenderer.invoke('app:saveSettings', settings),
  getActivityLog: (): Promise<unknown[]> => ipcRenderer.invoke('app:getActivityLog'),
  appendActivityLog: (entry: Record<string, unknown>): Promise<unknown[]> => ipcRenderer.invoke('app:appendActivityLog', entry),
  clearActivityLog: (): Promise<boolean> => ipcRenderer.invoke('app:clearActivityLog'),
  exportAuditReport: (reportData: Record<string, unknown>): Promise<{ saved: boolean; path?: string }> =>
    ipcRenderer.invoke('app:exportReport', reportData),
  launchItCommand: (commandId: string): Promise<{ launched: boolean; message: string }> =>
    ipcRenderer.invoke('app:launchItCommand', commandId),
  relaunchAsAdmin: (): Promise<boolean> => ipcRenderer.invoke('app:relaunchAsAdmin'),
  cleanAsAdmin: (itemIds: string[], useRecycleBin: boolean): Promise<unknown> =>
    ipcRenderer.invoke('app:cleanAsAdmin', itemIds, useRecycleBin),
  copyText: (text: string): Promise<boolean> => ipcRenderer.invoke('app:copyText', text)
};

contextBridge.exposeInMainWorld('byteClean', api);
