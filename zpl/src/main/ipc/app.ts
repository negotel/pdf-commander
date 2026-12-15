import { app, dialog, ipcMain, type BrowserWindow, type WebContents, type IpcMainInvokeEvent } from 'electron';
import { pathToFileURL } from 'node:url';
import type { AppInfo, ConversionProgress } from '../../shared/types';
import type { StorageService } from '../services/StorageService';
import type { ImportService } from '../services/ImportService';
import type { PdfService } from '../services/PdfService';
import type { PrinterService } from '../services/PrinterService';
import type { WorkspaceService } from '../services/WorkspaceService';

export function registerAppIpc(window: BrowserWindow, devUrl: string | undefined, rendererFile: string, storage: StorageService, importer: ImportService, pdf: PdfService, printer: PrinterService, workspace: WorkspaceService, contents: WebContents = window.webContents): void {
  const guard = (event: IpcMainInvokeEvent) => {
    const frame = event.senderFrame;
    const trustedUrl = devUrl ? new URL(devUrl).href : pathToFileURL(rendererFile).href;
    if (event.sender !== contents || !frame || frame !== contents.mainFrame || frame.url !== trustedUrl) {
      throw new Error('Origem IPC não autorizada.');
    }
  };
  const handle = (channel: string, action: (...args: unknown[]) => unknown, argumentCount = 0) => {
    ipcMain.removeHandler(channel);
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      guard(event);
      if (args.length !== argumentCount) throw new Error('Argumentos IPC inválidos.');
      return action(...args);
    });
  };
  const notifyConversion = (progress: ConversionProgress) => {
    if (window.isDestroyed()) return;
    contents.send('pdf:progress', progress);
    window.setProgressBar(progress.phase === 'converting' || progress.phase === 'waiting' ? progress.percent / 100 : -1);
  };
  handle('app:info', (): AppInfo => ({ name: 'Gerenciador de Etiquetas ZPL', version: app.getVersion() }));
  handle('library:list', (importId) => {
    if (importId !== null && typeof importId !== 'number') throw new Error('Arquivo de etiquetas inválido.');
    return storage.getLibrary(importId === null ? undefined : importId);
  }, 1);
  handle('workspace:state', () => workspace.getState());
  handle('workspace:choose', async () => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    const result = await dialog.showOpenDialog(window, { title: 'Escolha a pasta onde você coloca os arquivos ZIP', properties: ['openDirectory', 'createDirectory'] });
    if (result.canceled || !result.filePaths[0]) return null;
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    return workspace.choose(result.filePaths[0]);
  });
  handle('workspace:open', (id) => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    let last = 0;
    return workspace.open(id, (progress) => {
      if (window.isDestroyed()) return;
      const now = Date.now();
      if (progress.phase === 'extracting' && now - last < 100 && last !== 0) return;
      last = now;
      contents.send('zip:progress', progress);
      window.setProgressBar(progress.phase === 'extracting' ? 2 : -1);
    }, notifyConversion);
  }, 1);
  handle('storage:choose', async () => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    const result = await dialog.showOpenDialog(window, { title: 'Pasta para armazenar etiquetas', properties: ['openDirectory', 'createDirectory'] });
    if (result.canceled || !result.filePaths[0]) return null;
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    return storage.setDirectory(result.filePaths[0]);
  });
  handle('zip:import', async () => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Já existe um processamento em andamento.');
    const result = await dialog.showOpenDialog(window, { title: 'Escolha o arquivo com suas etiquetas', filters: [{ name: 'Arquivo ZIP com etiquetas', extensions: ['zip'] }], properties: ['openFile'] });
    if (result.canceled || !result.filePaths[0]) return null;
    if (!storage.getLibrary().storagePath) {
      const folder = await dialog.showOpenDialog(window, {
        title: 'Onde deseja guardar suas etiquetas? Escolha uma pasta para usar a partir de agora.',
        properties: ['openDirectory', 'createDirectory']
      });
      if (folder.canceled || !folder.filePaths[0]) return null;
      await storage.setDirectory(folder.filePaths[0]);
    }
    let last = 0;
    const imported = await importer.run(result.filePaths[0], (progress) => {
      if (window.isDestroyed()) return;
      const now = Date.now();
      if (progress.phase === 'extracting' && now - last < 100) return;
      last = now;
      contents.send('zip:progress', progress);
      window.setProgressBar(progress.phase === 'extracting' ? 2 : -1);
    });
    if (pdf.getSettings().autoConvert) await pdf.convert({ importId: imported.id }, notifyConversion);
    return imported;
  });
  handle('pdf:settings', () => pdf.getSettings());
  handle('pdf:settings-save', (value) => {
    if (importer.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    return pdf.saveSettings(value);
  }, 1);
  handle('pdf:convert', (request) => {
    if (importer.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar.');
    return pdf.convert(request, notifyConversion);
  }, 1);
  handle('pdf:cancel', () => pdf.cancel());
  handle('pdf:state', () => pdf.getProgress());
  handle('pdf:read', (id) => {
    if (typeof id !== 'number') throw new Error('Etiqueta inválida.');
    return pdf.readPdf(id);
  }, 1);
  handle('printer:list', () => printer.printers(contents));
  handle('printer:history', () => printer.history());
  handle('printer:mark', (ids, printed) => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) throw new Error('Aguarde o processamento terminar para atualizar a fila.');
    return storage.setPrintedState(ids, printed);
  }, 2);
  handle('printer:state', () => printer.getProgress());
  handle('printer:cancel', () => printer.cancel());
  handle('printer:print', (request) => {
    if (importer.isBusy || pdf.isBusy || workspace.isBusy) throw new Error('Aguarde a preparação das etiquetas terminar.');
    return printer.print(request, contents, (progress) => {
      if (window.isDestroyed()) return;
      contents.send('printer:progress', progress);
      window.setProgressBar(progress.phase === 'printing' ? progress.sent / progress.total : progress.phase === 'preparing' ? 2 : -1);
    }, notifyConversion);
  }, 1);
}
