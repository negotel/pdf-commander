import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { DEFAULT_LIMITS, ZipService } from './ZipService';
import { ZplService } from './ZplService';
import { StorageService } from './StorageService';
import { PdfImportService } from './PdfImportService';
import type { ImportLimits, ImportProgress, ImportResult } from '../../shared/types';

export class ImportService {
  private busy = false;
  constructor(private readonly storage: StorageService, private readonly limitsPath: string) {}
  get isBusy(): boolean { return this.busy; }

  async run(path: string, onProgress: (progress: ImportProgress) => void): Promise<ImportResult> {
    if (this.busy) throw new Error('Já existe uma importação em andamento.');
    const directory = this.storage.getLibrary().storagePath;
    if (!directory) throw new Error('Selecione uma pasta de armazenamento.');
    this.busy = true;
    const progress: ImportProgress = {
      phase: 'extracting', archive: basename(path), file: '', storedName: '',
      entries: 0, found: 0, processed: 0, saved: 0, duplicates: 0, skipped: 0, bytes: 0
    };
    let id: number | undefined;
    try {
      id = this.storage.beginImport(path);
      progress.importId = id;
      let overrides: Partial<ImportLimits> = {};
      try {
        const parsed: unknown = JSON.parse(await readFile(this.limitsPath, 'utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).some((key) => !(key in DEFAULT_LIMITS))) {
          throw new Error('Configuração de limites inválida.');
        }
        overrides = parsed;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      const zip = new ZipService({ ...DEFAULT_LIMITS, ...overrides });
      const zpl = new ZplService();
      const pdf = new PdfImportService();
      onProgress({ ...progress });
      await zip.extract(path, progress, async (name, content) => {
        let result: { duplicate: boolean; storedName: string };
        if (/\.pdf$/i.test(name)) {
          const dimensions = await pdf.inspect(content).catch((cause: unknown) => { throw new Error(`${name}: ${cause instanceof Error ? cause.message : String(cause)}`); });
          result = await this.storage.savePdf(directory, name, content, id!, dimensions.widthMm, dimensions.heightMm);
        } else {
          if (!zpl.isZpl(content)) { progress.skipped++; return; }
          result = await this.storage.save(directory, name, content, id!);
        }
        progress.storedName = result.storedName;
        if (result.duplicate) progress.duplicates++;
        else progress.saved++;
      }, () => onProgress({ ...progress }));
      progress.phase = 'completed';
    } catch (error) {
      progress.phase = 'failed';
      progress.error = error instanceof Error ? error.message : 'Falha ao importar ZIP.';
    } finally { this.busy = false; }
    if (id === undefined) throw new Error(progress.error ?? 'Falha ao registrar importação.');
    const result: ImportResult = { ...progress, id };
    this.storage.finishImport(result);
    onProgress({ ...progress });
    return result;
  }
}
