import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import type { ConversionProgress, InstalledPrinter, Label, PrintDocument, PrintDocumentResult, PrintHistory, PrintProgress, PrintRequest } from '../../shared/types';
import type { PdfService } from './PdfService';

class UncertainPrintError extends Error {}
type ReadyDocument = Extract<PrintDocumentResult, { ok: true }>;

export class PrinterService {
  private busy = false;
  private cancelled = false;
  private progress: PrintProgress | null = null;
  private worker: { window: BrowserWindow; url: string; document: PrintDocument; served: boolean; report(result: unknown): void } | null = null;

  constructor(private readonly db: DatabaseSync, private readonly pdf: PdfService) {
    const guard = (event: IpcMainInvokeEvent) => {
      if (!this.worker || event.sender !== this.worker.window.webContents || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== this.worker.url) {
        throw new Error('Origem de impressão não autorizada.');
      }
      return this.worker;
    };
    ipcMain.handle('print-worker:document', (event, ...args: unknown[]) => {
      const worker = guard(event);
      if (args.length || worker.served) throw new Error('Documento de impressão indisponível.');
      worker.served = true;
      return worker.document;
    });
    ipcMain.handle('print-worker:ready', (event, result: unknown, ...args: unknown[]) => {
      const worker = guard(event);
      if (args.length || !worker.served) throw new Error('Resposta de impressão inválida.');
      worker.report(result);
    });
  }

  get isBusy(): boolean { return this.busy; }
  getProgress(): PrintProgress | null { return this.progress ? { ...this.progress } : null; }
  cancel(): void {
    this.cancelled = true;
    if (this.busy && this.progress?.phase === 'preparing') this.pdf.cancel();
  }
  history(): PrintHistory[] {
    return this.db.prepare('SELECT * FROM print_jobs ORDER BY id DESC LIMIT 50').all() as unknown as PrintHistory[];
  }
  async printers(contents: WebContents): Promise<InstalledPrinter[]> {
    return (await contents.getPrintersAsync()).map((printer) => ({ name: printer.name, displayName: printer.displayName || printer.name }));
  }

  private validate(value: unknown): PrintRequest {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Solicitação de impressão inválida.');
    const request = value as PrintRequest;
    if (!Array.isArray(request.ids) || !request.ids.length || request.ids.length > 10000 || request.ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error('Selecione pelo menos uma etiqueta para imprimir.');
    if (typeof request.printerName !== 'string' || !request.printerName.trim() || request.printerName.length > 1024) throw new Error('Escolha a impressora de destino.');
    if (!Number.isSafeInteger(request.copies) || request.copies < 1 || request.copies > 100) throw new Error('Informe de 1 a 100 cópias.');
    return { ids: [...new Set(request.ids)], printerName: request.printerName, copies: request.copies };
  }

  async print(value: unknown, contents: WebContents, notify: (progress: PrintProgress) => void, onConversion: (progress: ConversionProgress) => void): Promise<PrintProgress> {
    if (this.busy) throw new Error('Já existe um envio para impressão em andamento.');
    const request = this.validate(value);
    this.busy = true; this.cancelled = false;
    let jobId: number | undefined;
    const progress: PrintProgress = { phase: 'preparing', total: request.ids.length, sent: 0, file: '', printerName: request.printerName, copies: request.copies, message: 'Conferindo os arquivos selecionados…' };
    const report = () => { this.progress = { ...progress }; notify({ ...progress }); };
    try {
      if (!(await this.printers(contents)).some((printer) => printer.name === request.printerName)) throw new Error('A impressora escolhida não está mais disponível. Atualize a lista e escolha novamente.');
      const paper = this.pdf.getSettings();
      const labels: Label[] = [];
      report();
      const preparationIds: number[] = [];
      // Prepare only missing selected ZPLs; never send PDFs to Labelary.
      for (const id of request.ids) {
        if (this.cancelled) break;
        const label = this.db.prepare('SELECT * FROM labels WHERE id=?').get(id) as unknown as Label | undefined;
        if (!label || label.fileStatus !== 'available') throw new Error(`O arquivo ${label?.originalName ?? id} está indisponível. Abra o ZIP novamente para recuperar.`);
        let ready = false;
        if (label.conversionStatus === 'ready') {
          try { ready = !!await this.pdf.readPdf(id); }
          catch (cause) { if (label.sourceType === 'pdf') throw cause; }
        }
        if (!ready) {
          if (label.sourceType === 'pdf') throw new Error(`O PDF ${label.originalName} está indisponível. Abra o ZIP novamente para recuperar.`);
          preparationIds.push(id);
        }
        labels.push(label);
      }
      if (this.cancelled) { progress.phase = 'cancelled'; progress.message = 'Envio cancelado antes de iniciar.'; report(); return { ...progress }; }
      if (preparationIds.length) {
        progress.message = 'Preparando as etiquetas antes de imprimir…'; report();
        const preparation = await this.pdf.convert({ ids: preparationIds }, onConversion);
        if (this.cancelled || preparation.phase === 'cancelled') {
          progress.phase = 'cancelled'; progress.message = 'Preparação cancelada. Nenhum arquivo foi enviado para impressão.';
          return { ...progress };
        }
        if (preparation.phase !== 'completed' || preparation.failed > 0) throw new Error(`A preparação não foi concluída. Nenhum arquivo foi enviado para impressão. ${preparation.message}`);
      }
      // Recheck the complete selection and printer after potentially waiting for Labelary.
      for (const label of labels) {
        if (!await this.pdf.readPdf(label.id)) throw new Error(`Não foi possível preparar ${label.originalName}. Nenhum arquivo foi enviado para impressão.`);
      }
      if (this.cancelled) { progress.phase = 'cancelled'; progress.message = 'Envio cancelado antes de iniciar.'; return { ...progress }; }
      if (!(await this.printers(contents)).some((printer) => printer.name === request.printerName)) throw new Error('A impressora escolhida não está mais disponível. Nenhum arquivo foi enviado.');
      progress.phase = 'printing'; progress.message = 'Arquivos prontos. Iniciando impressão…'; report();
      jobId = Number(this.db.prepare('INSERT INTO print_jobs(printerName,copies,labelCount,startedAt) VALUES (?,?,?,?)').run(request.printerName, request.copies, labels.length, new Date().toISOString()).lastInsertRowid);
      for (const label of labels) this.db.prepare('INSERT INTO print_items(jobId,labelId) VALUES (?,?)').run(jobId, label.id);
      for (const label of labels) {
        if (this.cancelled) break;
        progress.file = label.originalName; progress.message = 'Preparando o envio para a impressora escolhida…'; report();
        this.db.prepare("UPDATE print_items SET state='preparing' WHERE jobId=? AND labelId=?").run(jobId, label.id);
        try {
          const bytes = await this.pdf.readPdf(label.id);
          if (!bytes) throw new Error('PDF indisponível. Atualize a visualização.');
          const sent = await this.renderAndPrint({ bytes, dpmm: paper.dpmm, paperWidthMm: paper.widthMm, paperHeightMm: paper.heightMm }, request, () => {
            this.db.prepare("UPDATE print_items SET state='sending' WHERE jobId=? AND labelId=?").run(jobId!, label.id);
            progress.message = 'Enviando para a impressora…'; report();
          });
          if (!sent) break;
          this.db.exec('BEGIN IMMEDIATE');
          try {
            this.db.prepare("UPDATE print_items SET state='sent' WHERE jobId=? AND labelId=?").run(jobId, label.id);
            this.db.prepare('UPDATE print_jobs SET sentCount=sentCount+1 WHERE id=?').run(jobId);
            this.db.prepare('UPDATE labels SET printedAt=? WHERE id=?').run(new Date().toISOString(), label.id);
            this.db.exec('COMMIT');
          } catch (error) { this.db.exec('ROLLBACK'); throw error; }
          progress.sent++; progress.sentLabelId = label.id; report();
        } catch (error) {
          this.db.prepare('UPDATE print_items SET state=?,error=? WHERE jobId=? AND labelId=?')
            .run(error instanceof UncertainPrintError ? 'uncertain' : 'error', error instanceof Error ? error.message : String(error), jobId, label.id);
          throw error; // Stop; do not automatically resend a potentially accepted job.
        }
      }
      progress.phase = this.cancelled && progress.sent < progress.total ? 'cancelled' : 'completed';
      progress.message = progress.phase === 'completed' ? 'Etiquetas enviadas à fila da impressora.' : 'Próximos envios cancelados. Os já enviados continuam na fila da impressora.';
    } catch (error) {
      progress.phase = 'failed'; progress.message = error instanceof Error ? error.message : 'Não foi possível enviar para impressão.';
    } finally {
      if (jobId !== undefined) {
        this.db.prepare('UPDATE print_jobs SET status=?,error=? WHERE id=?').run(progress.phase, progress.phase === 'failed' ? progress.message : null, jobId);
        this.db.prepare("UPDATE print_items SET state='cancelled' WHERE jobId=? AND state IN ('queued','preparing')").run(jobId);
      }
      this.busy = false; report();
    }
    return { ...progress };
  }

  private async renderAndPrint(document: PrintDocument, request: PrintRequest, beforeSend: () => void): Promise<boolean> {
    const window = new BrowserWindow({ show: false, width: 900, height: 1000, webPreferences: {
      preload: join(__dirname, '../preload/printer.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false
    } });
    const dev = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL : undefined;
    const file = join(__dirname, '../renderer/print.html');
    const url = dev ? new URL('print.html', dev).href : pathToFileURL(file).href;
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.webContents.on('will-attach-webview', (event) => event.preventDefault());
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ready = new Promise<ReadyDocument>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('A preparação para impressão demorou demais. Nenhum novo envio foi feito.')), 120_000);
      this.worker = { window, url, document, served: false, report: (value) => {
        if (!value || typeof value !== 'object') return reject(new Error('Resposta de impressão inválida.'));
        const result = value as PrintDocumentResult;
        if (!result.ok) return reject(new Error(typeof result.error === 'string' ? result.error.slice(0, 1000) : 'Falha ao preparar a impressão.'));
        if (!Number.isFinite(result.widthMm) || !Number.isFinite(result.heightMm) || result.widthMm < 5 || result.widthMm > 381 || result.heightMm < 5 || result.heightMm > 381 || !Number.isSafeInteger(result.pages) || result.pages < 1 || result.pages > 50) return reject(new Error('Dimensões ou páginas inválidas para impressão.'));
        resolve(result);
      } };
      window.once('closed', () => reject(new Error('A janela de impressão foi encerrada antes do envio.')));
      window.webContents.once('render-process-gone', () => reject(new Error('Não foi possível preparar o documento para impressão.')));
    });
    try {
      const [, dimensions] = await Promise.all([dev ? window.loadURL(url) : window.loadFile(file), ready]);
      clearTimeout(timer);
      if (this.cancelled) return false;
      await new Promise<void>((resolve, reject) => {
        let settled = false;
        const finish = (error?: Error) => {
          if (settled) return;
          settled = true; clearTimeout(printTimer); window.removeListener('closed', closed);
          if (error) reject(error); else resolve();
        };
        const closed = () => finish(new UncertainPrintError('Envio interrompido. Confira a fila da impressora antes de repetir.'));
        const printTimer = setTimeout(() => finish(new UncertainPrintError('O Windows não confirmou o envio. Confira a fila da impressora antes de repetir.')), 120_000);
        window.once('closed', closed);
        try {
          beforeSend();
          window.webContents.print({
            silent: true, deviceName: request.printerName, copies: request.copies, collate: true,
            printBackground: true, margins: { marginType: 'none' }, scaleFactor: 100,
            pageSize: { width: Math.round(dimensions.widthMm * 1000), height: Math.round(dimensions.heightMm * 1000) }
          }, (success, failureReason) => finish(success ? undefined : new Error(`O Windows não aceitou o envio: ${failureReason || 'motivo não informado'}.`)));
        } catch (error) { finish(error instanceof Error ? error : new Error(String(error))); }
      });
      return true;
    } finally {
      clearTimeout(timer); this.worker = null;
      if (!window.isDestroyed()) window.destroy();
    }
  }
}
