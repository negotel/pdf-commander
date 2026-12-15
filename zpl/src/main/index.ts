import { app, BrowserWindow, dialog } from 'electron';
import { join } from 'node:path';
import { registerAppIpc } from './ipc/app';
import { openDatabase } from './database/Database';
import { StorageService } from './services/StorageService';
import { ImportService } from './services/ImportService';
import { PdfService } from './services/PdfService';
import { PrinterService } from './services/PrinterService';
import { WorkspaceService } from './services/WorkspaceService';

// Keep the same database/settings location in development and after installation.
if (app.isPackaged) app.setPath('userData', join(app.getPath('appData'), 'gerenciador-etiquetas-zpl'));
if (process.platform === 'win32') app.setAppUserModelId('br.com.etiquetas.zpl');

let storage: StorageService;
let importer: ImportService;
let pdf: PdfService;
let printer: PrinterService;
let workspace: WorkspaceService;

function createWindow(): void {
  const window = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 920,
    minHeight: 640,
    title: 'Gerenciador de Etiquetas ZPL',
    backgroundColor: '#0b1120',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined;
  const rendererFile = join(__dirname, '../renderer/index.html');
  registerAppIpc(window, devUrl, rendererFile, storage, importer, pdf, printer, workspace);
  window.on('close', (event) => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) {
      event.preventDefault();
      dialog.showErrorBox('Processamento em andamento', 'Aguarde o processamento e o envio para impressão terminarem antes de fechar a janela.');
    }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  const loading = devUrl ? window.loadURL(devUrl) : window.loadFile(rendererFile);
  void loading.catch((error: unknown) => {
    console.error('Falha ao carregar a interface:', error);
    window.destroy();
  });
}

const singleInstance = app.requestSingleInstanceLock();
if (!singleInstance) app.quit();

app.on('second-instance', () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (window) { if (window.isMinimized()) window.restore(); window.focus(); }
});

if (singleInstance) void app.whenReady().then(async () => {
  const db = openDatabase(join(app.getPath('userData'), 'labels.sqlite'));
  storage = new StorageService(db);
  importer = new ImportService(storage, join(app.getPath('userData'), 'import-limits.json'));
  pdf = new PdfService(db);
  printer = new PrinterService(db, pdf);
  workspace = new WorkspaceService(db, storage, importer, pdf);
  await storage.reconcile();
  app.on('will-quit', () => db.close());
  app.on('before-quit', (event) => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) {
      event.preventDefault();
      dialog.showErrorBox('Processamento em andamento', 'Aguarde o processamento e o envio para impressão terminarem antes de fechar o aplicativo.');
    }
  });
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error: unknown) => {
  dialog.showErrorBox('Falha ao iniciar', error instanceof Error ? error.message : String(error));
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
