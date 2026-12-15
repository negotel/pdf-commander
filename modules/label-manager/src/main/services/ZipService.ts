import { stat } from 'node:fs/promises';
import { basename } from 'node:path';
import yauzl, { type Entry, type ZipFile } from 'yauzl';
import CRC32 from 'crc-32';
import type { ImportLimits, ImportProgress } from '../../shared/types';

export const DEFAULT_LIMITS: ImportLimits = {
  maxDepth: 12,
  maxEntries: 10_000,
  maxEntryBytes: 32 * 1024 * 1024,
  maxTotalBytes: 512 * 1024 * 1024,
  maxArchiveBytes: 128 * 1024 * 1024,
  maxCompressionRatio: 200
};

export class ZipService {
  constructor(private readonly limits: ImportLimits = DEFAULT_LIMITS) {
    for (const [key, value] of Object.entries(limits)) {
      if (!Number.isSafeInteger(value) || value < 1 || value > DEFAULT_LIMITS[key as keyof ImportLimits] * 4) {
        throw new Error(`Limite de importação inválido: ${key}.`);
      }
    }
  }

  async extract(
    file: string,
    progress: ImportProgress,
    onText: (name: string, content: Buffer) => Promise<void>,
    onProgress: () => void
  ): Promise<void> {
    const info = await stat(file);
    if (!info.isFile() || info.size > this.limits.maxArchiveBytes) throw new Error('ZIP excede o limite de tamanho.');
    const zip = await new Promise<ZipFile>((resolve, reject) => {
      yauzl.open(file, { lazyEntries: true, autoClose: false, strictFileNames: true }, (error, archive) => {
        if (error || !archive) reject(error ?? new Error('ZIP inválido.'));
        else resolve(archive);
      });
    });
    await this.walk(zip, basename(file), 0, progress, onText, onProgress);
  }

  private walk(zip: ZipFile, archiveName: string, depth: number, progress: ImportProgress,
    onText: (name: string, content: Buffer) => Promise<void>, onProgress: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let completedEntries = 0;
      let currentFile = '';
      const announce = () => {
        progress.archive = archiveName;
        progress.file = currentFile;
        progress.archiveEntries = zip.entryCount;
        progress.archiveProcessed = completedEntries;
        progress.archivePercent = zip.entryCount ? Math.round(completedEntries / zip.entryCount * 100) : 100;
        onProgress();
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        zip.close();
        reject(error);
      };
      zip.on('error', fail);
      zip.on('end', () => {
        if (settled) return;
        settled = true;
        zip.close();
        resolve();
      });
      zip.on('entry', (entry: Entry) => {
        void (async () => {
          if (++progress.entries > this.limits.maxEntries) throw new Error('Limite total de entradas excedido.');
          this.validate(entry);
          currentFile = entry.fileName;
          progress.storedName = '';
          announce();
          if (entry.fileName.endsWith('/')) return;
          const txt = /\.txt$/i.test(entry.fileName);
          const pdf = /\.pdf$/i.test(entry.fileName);
          const nested = /\.zip$/i.test(entry.fileName);
          if (!txt && !pdf && !nested) { progress.skipped++; return; }
          if (nested && depth >= this.limits.maxDepth) throw new Error('Profundidade máxima de ZIPs excedida.');
          if (txt || pdf) progress.found++;
          const content = await this.readEntry(zip, entry, progress, announce);
          if (nested) {
            const child = await new Promise<ZipFile>((resolveChild, rejectChild) => {
              yauzl.fromBuffer(content, { lazyEntries: true, autoClose: false, strictFileNames: true }, (error, result) => {
                if (error || !result) rejectChild(error ?? new Error('ZIP aninhado inválido.'));
                else resolveChild(result);
              });
            });
            await this.walk(child, entry.fileName, depth + 1, progress, onText, onProgress);
          } else {
            await onText(entry.fileName.split('/').at(-1)!, content);
            progress.processed++;
          }
        })().then(() => {
          if (!settled) { completedEntries++; announce(); zip.readEntry(); }
        }).catch(fail);
      });
      announce();
      zip.readEntry();
    });
  }

  private validate(entry: Entry): void {
    const name = entry.fileName;
    const parts = name.replace(/\/$/, '').split('/');
    if (!name || name.includes('\\') || name.startsWith('/') || parts.some((part) =>
      !part || part === '.' || part === '..' || /[<>:"|?*\x00-\x1f]/.test(part) || /[. ]$/.test(part) ||
      /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part))) throw new Error(`Caminho ZIP inseguro: ${name}`);
    const mode = (entry.externalFileAttributes >>> 16) & 0xf000;
    if (mode && mode !== 0x8000 && mode !== 0x4000) throw new Error(`Tipo de entrada não permitido: ${name}`);
    if (entry.generalPurposeBitFlag & 1) throw new Error('ZIP criptografado não é suportado.');
    if (entry.uncompressedSize > this.limits.maxEntryBytes) throw new Error(`Arquivo excede o limite: ${name}`);
    if (entry.uncompressedSize / Math.max(1, entry.compressedSize) > this.limits.maxCompressionRatio) {
      throw new Error(`Razão de compressão excessiva: ${name}`);
    }
  }

  private async readEntry(zip: ZipFile, entry: Entry, progress: ImportProgress, onProgress: () => void): Promise<Buffer> {
    const stream = await new Promise<NodeJS.ReadableStream>((resolve, reject) => {
      zip.openReadStream(entry, (error, result) => {
        if (error || !result) reject(error ?? new Error('Não foi possível ler a entrada.'));
        else resolve(result);
      });
    });
    const chunks: Buffer[] = [];
    let size = 0;
    let checksum = 0;
    for await (const raw of stream as import('node:stream').Readable) {
      const chunk = Buffer.from(raw);
      size += chunk.length;
      progress.bytes += chunk.length;
      if (size > this.limits.maxEntryBytes || progress.bytes > this.limits.maxTotalBytes) {
        throw new Error('Limite de bytes descompactados excedido.');
      }
      checksum = CRC32.buf(chunk, checksum);
      chunks.push(chunk);
      onProgress();
    }
    if (size !== entry.uncompressedSize || (checksum >>> 0) !== entry.crc32) {
      throw new Error(`Entrada corrompida (tamanho/CRC): ${entry.fileName}`);
    }
    return Buffer.concat(chunks, size);
  }
}
