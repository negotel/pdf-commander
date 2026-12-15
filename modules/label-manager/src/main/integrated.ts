import { app, BrowserWindow, dialog } from 'electron';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { registerAppIpc } from './ipc/app';
import { openDatabase } from './database/Database';
import { StorageService } from './services/StorageService';
import { ImportService } from './services/ImportService';
import { PdfService } from './services/PdfService';
import { PrinterService } from './services/PrinterService';
import { WorkspaceService } from './services/WorkspaceService';

let initializing: Promise<void> | undefined;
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

export async function initializeLabelManager(parent: BrowserWindow, devUrl: string | undefined, rendererFile: string): Promise<void> {
  initializing ??= initialize().catch((error: unknown) => { initializing = undefined; throw error; });
  await initializing;
  registerAppIpc(parent, devUrl, rendererFile, services.storage, services.importer, services.pdf, services.printer, services.workspace);
}
