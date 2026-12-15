import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi, ImportProgress, ConversionProgress, PrintProgress } from '../shared/types';

const api: DesktopApi = {
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  getLibrary: (importId) => ipcRenderer.invoke('library:list', importId ?? null),
  getWorkspace: () => ipcRenderer.invoke('workspace:state'),
  chooseWorkspace: () => ipcRenderer.invoke('workspace:choose'),
  openWorkspaceFile: (id) => ipcRenderer.invoke('workspace:open', id),
  chooseStorage: () => ipcRenderer.invoke('storage:choose'),
  importZip: () => ipcRenderer.invoke('zip:import'),
  getPdfSettings: () => ipcRenderer.invoke('pdf:settings'),
  savePdfSettings: (settings) => ipcRenderer.invoke('pdf:settings-save', settings),
  convertLabels: (request) => ipcRenderer.invoke('pdf:convert', request),
  cancelConversion: () => ipcRenderer.invoke('pdf:cancel'),
  getConversionProgress: () => ipcRenderer.invoke('pdf:state'),
  readPdf: (labelId) => ipcRenderer.invoke('pdf:read', labelId),
  getPrinters: () => ipcRenderer.invoke('printer:list'),
  printLabels: (request) => ipcRenderer.invoke('printer:print', request),
  cancelPrinting: () => ipcRenderer.invoke('printer:cancel'),
  getPrintProgress: () => ipcRenderer.invoke('printer:state'),
  getPrintHistory: () => ipcRenderer.invoke('printer:history'),
  setPrintedState: (ids, printed) => ipcRenderer.invoke('printer:mark', ids, printed),
  onPrintProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: PrintProgress) => callback(progress);
    ipcRenderer.on('printer:progress', listener);
    return () => { ipcRenderer.removeListener('printer:progress', listener); };
  },
  onConversionProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ConversionProgress) => callback(progress);
    ipcRenderer.on('pdf:progress', listener);
    return () => { ipcRenderer.removeListener('pdf:progress', listener); };
  },
  onImportProgress: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ImportProgress) => callback(progress);
    ipcRenderer.on('zip:progress', listener);
    return () => { ipcRenderer.removeListener('zip:progress', listener); };
  }
};

contextBridge.exposeInMainWorld('desktop', Object.freeze(api));
