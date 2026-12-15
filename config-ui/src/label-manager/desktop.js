const { ipcRenderer } = window.require('electron');
const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);
const listen = (channel) => (callback) => { const handler = (_event, value) => callback(value); ipcRenderer.on(channel, handler); return () => ipcRenderer.removeListener(channel, handler); };
window.desktop = {
  getAppInfo: invoke('app:info'), getLibrary: (id) => ipcRenderer.invoke('library:list', id ?? null),
  getWorkspace: invoke('workspace:state'), chooseWorkspace: invoke('workspace:choose'), openWorkspaceFile: invoke('workspace:open'),
  chooseStorage: invoke('storage:choose'), importZip: invoke('zip:import'), getPdfSettings: invoke('pdf:settings'),
  savePdfSettings: invoke('pdf:settings-save'), convertLabels: invoke('pdf:convert'), cancelConversion: invoke('pdf:cancel'),
  getConversionProgress: invoke('pdf:state'), readPdf: invoke('pdf:read'), getPrinters: invoke('printer:list'),
  printLabels: invoke('printer:print'), cancelPrinting: invoke('printer:cancel'), getPrintProgress: invoke('printer:state'),
  getPrintHistory: invoke('printer:history'), setPrintedState: invoke('printer:mark'),
  onPrintProgress: listen('printer:progress'), onConversionProgress: listen('pdf:progress'), onImportProgress: listen('zip:progress')
};
