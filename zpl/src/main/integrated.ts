import { app, BrowserWindow, WebContentsView, dialog } from 'electron';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { registerAppIpc } from './ipc/app';
import { openDatabase } from './database/Database';
import { StorageService } from './services/StorageService';
import { ImportService } from './services/ImportService';
import { PdfService } from './services/PdfService';
import { PrinterService } from './services/PrinterService';
import { WorkspaceService } from './services/WorkspaceService';

let current: WebContentsView | undefined;
let initializing: Promise<void> | undefined;
let visibleRequest = 0;
let services: { storage: StorageService; importer: ImportService; pdf: PdfService; printer: PrinterService; workspace: WorkspaceService };

async function initialize(): Promise<void> {
  // Reuse the standalone application's data, regardless of the parent app name.
  const dataPath = join(app.getPath('appData'), 'gerenciador-etiquetas-zpl');
  await mkdir(dataPath, { recursive: true });
  const db = openDatabase(join(dataPath, 'labels.sqlite'));
  const storage = new StorageService(db);
  const importer = new ImportService(storage, join(dataPath, 'import-limits.json'));
  const pdf = new PdfService(db);
  const printer = new PrinterService(db, pdf);
  const workspace = new WorkspaceService(db, storage, importer, pdf);
  await storage.reconcile();
  services = { storage, importer, pdf, printer, workspace };
  app.on('before-quit', (event) => {
    if (importer.isBusy || pdf.isBusy || printer.isBusy || workspace.isBusy) {
      event.preventDefault();
      dialog.showErrorBox('Processamento em andamento', 'Aguarde o processamento e a impressão terminarem.');
    }
  });
  app.once('will-quit', () => db.close());
}

export async function openLabelManager(parent: BrowserWindow, bounds: Electron.Rectangle): Promise<void> {
  const request = ++visibleRequest;
  initializing ??= initialize().catch((error: unknown) => { initializing = undefined; throw error; });
  await initializing;
  if (request !== visibleRequest || parent.isDestroyed()) return;
  if (!current || current.webContents.isDestroyed()) {
    const view = new WebContentsView({ webPreferences: { preload: join(__dirname, '../preload/index.js'), contextIsolation: true, nodeIntegration: false, sandbox: true } });
    current = view;
    const rendererFile = join(__dirname, '../renderer/index.html');
    registerAppIpc(parent, undefined, rendererFile, services.storage, services.importer, services.pdf, services.printer, services.workspace, view.webContents);
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.webContents.on('will-navigate', (event) => event.preventDefault());
    await view.webContents.loadFile(rendererFile);
  }
  if (request !== visibleRequest || parent.isDestroyed()) return;
  parent.contentView.addChildView(current);
  current.setBounds(bounds);
}

export function hideLabelManager(parent: BrowserWindow): void {
  visibleRequest++;
  if (current && !current.webContents.isDestroyed()) parent.contentView.removeChildView(current);
}
