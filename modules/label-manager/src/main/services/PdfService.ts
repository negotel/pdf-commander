import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ConversionProgress, ConversionRequest, Label, PdfSettings } from '../../shared/types';
import { LabelaryService, QueuePausedError } from './LabelaryService';
import { ZplService } from './ZplService';

const DEFAULT_SETTINGS: PdfSettings = { widthMm: 100, heightMm: 150, dpmm: 8, autoConvert: true };

export class PdfService {
  private controller: AbortController | null = null;
  private progress: ConversionProgress | null = null;
  private readonly labelary: LabelaryService;
  constructor(private readonly db: DatabaseSync) { this.labelary = new LabelaryService(db); }
  get isBusy(): boolean { return this.controller !== null; }
  getProgress(): ConversionProgress | null { return this.progress ? { ...this.progress } : null; }
  cancel(): void { this.controller?.abort(new Error('Conversão cancelada pelo usuário.')); }

  getSettings(): PdfSettings {
    const row = this.db.prepare("SELECT value FROM settings WHERE key='pdfSettings'").get();
    return row ? this.validateSettings(JSON.parse(String(row.value))) : { ...DEFAULT_SETTINGS };
  }

  validateSettings(value: unknown): PdfSettings {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Configuração PDF inválida.');
    const settings = value as PdfSettings;
    if (typeof settings.widthMm !== 'number' || !Number.isFinite(settings.widthMm) || settings.widthMm < 5 || settings.widthMm > 381 ||
      typeof settings.heightMm !== 'number' || !Number.isFinite(settings.heightMm) || settings.heightMm < 5 || settings.heightMm > 381 ||
      ![6, 8, 12, 24].includes(settings.dpmm) || typeof settings.autoConvert !== 'boolean') {
      throw new Error('Dimensões devem estar entre 5 e 381 mm; resolução deve ser 6, 8, 12 ou 24 dpmm.');
    }
    return { widthMm: settings.widthMm, heightMm: settings.heightMm, dpmm: settings.dpmm, autoConvert: settings.autoConvert };
  }

  saveSettings(value: unknown): PdfSettings {
    if (this.isBusy) throw new Error('Aguarde a conversão terminar.');
    const settings = this.validateSettings(value);
    this.db.prepare("INSERT INTO settings(key,value) VALUES ('pdfSettings',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(settings));
    return settings;
  }

  private label(id: number): Label {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Etiqueta inválida.');
    const label = this.db.prepare('SELECT * FROM labels WHERE id=?').get(id) as unknown as Label | undefined;
    if (!label) throw new Error('Etiqueta não encontrada.');
    return label;
  }

  private async cachedPdf(label: Label): Promise<Buffer | null> {
    if (!label.pdfPath || !label.pdfHash) return null;
    try {
      const info = await lstat(label.pdfPath);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 32 * 1024 * 1024) return null;
      const bytes = await readFile(label.pdfPath);
      if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-' || createHash('sha256').update(bytes).digest('hex') !== label.pdfHash) return null;
      return bytes;
    } catch { return null; }
  }

  async readPdf(id: number): Promise<Uint8Array | null> {
    const label = this.label(id);
    if (label.conversionStatus !== 'ready') return null;
    const bytes = await this.cachedPdf(label);
    if (!bytes) {
      if (label.sourceType === 'pdf') {
        this.db.prepare("UPDATE labels SET fileStatus='error',conversionStatus='error',conversionError='PDF original ausente ou alterado. Abra o ZIP novamente para recuperar.' WHERE id=?").run(id);
        throw new Error('PDF original ausente ou alterado. Abra o ZIP novamente para recuperar.');
      }
      this.db.prepare("UPDATE labels SET conversionStatus='pending',conversionError='PDF em cache ausente ou inválido. Converta novamente.' WHERE id=?").run(id);
      throw new Error('PDF em cache ausente ou inválido. Converta novamente.');
    }
    return new Uint8Array(bytes);
  }

  private selectLabels(value: unknown): { labels: Label[]; force: boolean } {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Solicitação de conversão inválida.');
    const request = value as ConversionRequest;
    if (Object.keys(request).some((key) => !['ids', 'importId', 'force'].includes(key)) ||
      (request.force !== undefined && typeof request.force !== 'boolean') ||
      (request.importId !== undefined && (!Number.isSafeInteger(request.importId) || request.importId < 1)) ||
      (request.ids !== undefined && (!Array.isArray(request.ids) || request.ids.length > 10000 || request.ids.some((id) => !Number.isSafeInteger(id) || id < 1)))) {
      throw new Error('Solicitação de conversão inválida.');
    }
    let labels = this.db.prepare("SELECT * FROM labels WHERE fileStatus='available' ORDER BY id").all() as unknown as Label[];
    if (request.importId !== undefined) {
      const ids = new Set(this.db.prepare('SELECT labelId FROM import_labels WHERE importId=?').all(request.importId).map((row) => Number(row.labelId)));
      labels = labels.filter((label) => ids.has(label.id));
    }
    if (request.ids !== undefined) {
      const ids = new Set(request.ids);
      labels = labels.filter((label) => ids.has(label.id));
    }
    return { labels, force: request.force ?? false };
  }

  async convert(request: unknown, onProgress: (progress: ConversionProgress) => void): Promise<ConversionProgress> {
    if (this.isBusy) throw new Error('Já existe uma conversão em andamento.');
    const { labels, force } = this.selectLabels(request);
    const settings = this.getSettings();
    const controller = new AbortController();
    this.controller = controller;
    const progress: ConversionProgress = {
      phase: 'converting', total: labels.length, processed: 0, converted: 0, cached: 0, failed: 0,
      percent: 0, file: '', labelId: null, message: 'Preparando conversão…', retryAt: null,
      requestsLast24h: this.labelary.requestCount
    };
    const notify = () => {
      progress.percent = progress.total ? Math.round(progress.processed / progress.total * 100) : 100;
      progress.requestsLast24h = this.labelary.requestCount;
      this.progress = { ...progress };
      onProgress({ ...progress });
    };
    try {
      notify();
      for (const label of labels) {
        controller.signal.throwIfAborted();
        progress.file = label.storedName;
        progress.labelId = label.id;
        progress.phase = 'converting';
        progress.message = 'Conferindo cache e arquivo original…';
        progress.retryAt = null;
        notify();
        const key = createHash('sha256').update(`${label.hash}|${settings.widthMm}|${settings.heightMm}|${settings.dpmm}|labelary-v1-strict-1`).digest('hex');
        try {
          if (label.sourceType === 'pdf') {
            if (!await this.cachedPdf(label)) {
              this.db.prepare("UPDATE labels SET fileStatus='error' WHERE id=?").run(label.id);
              throw new Error('PDF original ausente ou alterado. Abra o ZIP novamente para recuperar.');
            }
            this.db.prepare("UPDATE labels SET conversionStatus='ready',conversionError=NULL WHERE id=?").run(label.id);
            progress.cached++;
          } else if (!force && label.pdfKey === key && await this.cachedPdf(label)) {
            this.db.prepare("UPDATE labels SET conversionStatus='ready',conversionError=NULL WHERE id=?").run(label.id);
            progress.cached++;
          } else {
            const info = await lstat(label.path);
            if (!info.isFile() || info.isSymbolicLink() || info.size > 1_000_000) throw new Error('TXT inválido ou maior que 1 MB (limite Labelary).');
            const content = await readFile(label.path);
            if (createHash('sha256').update(content).digest('hex') !== label.hash) throw new Error('O TXT original foi alterado. Reimporte o arquivo.');
            new ZplService().assertRenderable(content);
            this.db.prepare("UPDATE labels SET conversionStatus='converting',conversionError=NULL WHERE id=?").run(label.id);
            progress.message = 'Convertendo no Labelary…';
            notify();
            const bytes = await this.labelary.render(content, settings, controller.signal, (until, message) => {
              progress.phase = until ? 'waiting' : 'converting'; progress.retryAt = until || null; progress.message = message; notify();
            });
            controller.signal.throwIfAborted();
            progress.phase = 'converting'; progress.retryAt = null;
            const cacheDirectory = join(dirname(label.path), '.pdf-cache');
            await mkdir(cacheDirectory, { recursive: true });
            if ((await lstat(cacheDirectory)).isSymbolicLink()) throw new Error('Pasta de cache não pode ser um link.');
            const path = join(cacheDirectory, `${key}-${randomUUID()}.pdf`);
            const file = await open(path, 'wx');
            try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
            this.db.prepare("UPDATE labels SET conversionStatus='ready',conversionError=NULL,pdfPath=?,pdfKey=?,pdfHash=?,pdfWidthMm=?,pdfHeightMm=?,pdfDpmm=? WHERE id=?")
              .run(path, key, createHash('sha256').update(bytes).digest('hex'), settings.widthMm, settings.heightMm, settings.dpmm, label.id);
            progress.converted++;
          }
          progress.processed++;
          progress.message = 'PDF disponível.';
        } catch (error) {
          if (controller.signal.aborted || error instanceof QueuePausedError) {
            this.db.prepare("UPDATE labels SET conversionStatus='pending',conversionError=? WHERE id=?").run(error instanceof Error ? error.message : 'Conversão interrompida.', label.id);
            throw error;
          }
          this.db.prepare("UPDATE labels SET conversionStatus='error',conversionError=? WHERE id=?").run(error instanceof Error ? error.message : String(error), label.id);
          progress.phase = 'converting'; progress.retryAt = null;
          progress.failed++; progress.processed++;
          progress.message = error instanceof Error ? error.message : 'Falha na conversão.';
        }
        notify();
      }
      progress.phase = 'completed';
      progress.message = progress.failed ? 'Conversão concluída com erros. Consulte as etiquetas sinalizadas.' : 'Conversão concluída.';
    } catch (error) {
      progress.phase = controller.signal.aborted ? 'cancelled' : 'paused';
      progress.message = error instanceof Error ? error.message : 'Conversão interrompida.';
      progress.retryAt = error instanceof QueuePausedError ? error.retryAt : null;
    } finally {
      this.controller = null;
      notify();
    }
    return { ...progress };
  }
}
