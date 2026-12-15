import { contextBridge, ipcRenderer } from 'electron';
import type { PrintWorkerApi } from '../shared/types';

const api: PrintWorkerApi = {
  getDocument: () => ipcRenderer.invoke('print-worker:document'),
  ready: (result) => ipcRenderer.invoke('print-worker:ready', result)
};
contextBridge.exposeInMainWorld('desktopPrint', Object.freeze(api));
