import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, lstat, open, readFile, realpath } from 'node:fs/promises';
import { basename, join, parse } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ImportHistory, ImportResult, Label, Library } from '../../shared/types';

export class StorageService {
  constructor(private readonly db: DatabaseSync) {}

  getLibrary(importId?: number): Library {
    if (importId !== undefined && (!Number.isSafeInteger(importId) || importId < 1)) throw new Error('Arquivo de etiquetas inválido.');
    const setting = this.db.prepare("SELECT value FROM settings WHERE key = 'storagePath'").get();
    const labels = importId === undefined
      ? this.db.prepare("SELECT *,CASE WHEN printedAt IS NULL THEN 'pending' ELSE 'printed' END AS printStatus,CASE WHEN sourceType='zpl' AND fileStatus='available' AND conversionStatus IN ('pending','error') THEN 1 ELSE 0 END AS canConvert FROM labels ORDER BY id DESC").all()
      : this.db.prepare("SELECT l.*,CASE WHEN l.printedAt IS NULL THEN 'pending' ELSE 'printed' END AS printStatus,CASE WHEN l.sourceType='zpl' AND l.fileStatus='available' AND l.conversionStatus IN ('pending','error') THEN 1 ELSE 0 END AS canConvert FROM labels l JOIN import_labels i ON i.labelId=l.id WHERE i.importId=? ORDER BY l.id DESC").all(importId);
    return {
      storagePath: setting ? String(setting.value) : null,
      labels: labels as unknown as Label[],
      imports: (importId === undefined ? this.db.prepare('SELECT * FROM imports ORDER BY id DESC').all() : this.db.prepare('SELECT * FROM imports WHERE id=?').all(importId)) as unknown as ImportHistory[],
      memberships: (importId === undefined ? this.db.prepare('SELECT importId, labelId FROM import_labels').all() : this.db.prepare('SELECT importId, labelId FROM import_labels WHERE importId=?').all(importId)) as unknown as Library['memberships']
    };
  }

  setPrintedState(ids: unknown, printed: unknown): Library {
    if (!Array.isArray(ids) || !ids.length || ids.length > 10000 || ids.some((id) => !Number.isSafeInteger(id) || id < 1) || typeof printed !== 'boolean') {
      throw new Error('Selecione as etiquetas para atualizar a fila.');
    }
    const uniqueIds = [...new Set(ids as number[])];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const timestamp = printed ? new Date().toISOString() : null;
      const update = this.db.prepare('UPDATE labels SET printedAt=? WHERE id=?');
      for (const id of uniqueIds) {
        if (!update.run(timestamp, id).changes) throw new Error('Uma das etiquetas selecionadas não foi encontrada.');
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
    return this.getLibrary();
  }

  async setDirectory(path: string): Promise<string> {
    const canonical = await realpath(path);
    if (!(await lstat(canonical)).isDirectory()) throw new Error('Pasta de armazenamento inválida.');
    await access(canonical, constants.W_OK);
    this.db.prepare("INSERT INTO settings(key,value) VALUES ('storagePath',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(canonical);
    return canonical;
  }

  beginImport(archive: string): number {
    return Number(this.db.prepare('INSERT INTO imports(archive,startedAt,processingVersion) VALUES (?,?,2)').run(basename(archive), new Date().toISOString()).lastInsertRowid);
  }

  finishImport(result: ImportResult): void {
    this.db.prepare('UPDATE imports SET status=?,saved=?,duplicates=?,error=? WHERE id=?')
      .run(result.phase, result.saved, result.duplicates, result.error ?? null, result.id);
  }

  private link(importId: number, labelId: number): void {
    this.db.prepare('INSERT OR IGNORE INTO import_labels(importId,labelId) VALUES (?,?)').run(importId, labelId);
  }

  async save(directory: string, originalName: string, content: Buffer, importId: number, sourceType: 'zpl' | 'pdf' = 'zpl'): Promise<{ duplicate: boolean; storedName: string }> {
    const hash = createHash('sha256').update(content).digest('hex');
    const existing = this.db.prepare('SELECT * FROM labels WHERE hash=?').get(hash) as unknown as Label | undefined;
    if (existing) {
      const healthy = await this.checkFile(existing, content.length);
      if (healthy) {
        this.db.prepare("UPDATE labels SET fileStatus='available' WHERE id=?").run(existing.id);
        this.link(importId, existing.id);
        this.db.prepare('UPDATE imports SET duplicates=duplicates+1 WHERE id=?').run(importId);
        return { duplicate: true, storedName: existing.storedName };
      }
    }
    const parsed = parse(basename(originalName));
    const stem = parsed.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').slice(0, 120) || 'etiqueta';
    let labelId = existing?.id;
    for (let suffix = 0; suffix < 100_000; suffix++) {
      const storedName = `${stem}${suffix ? `_${suffix}` : ''}.${sourceType === 'pdf' ? 'pdf' : 'txt'}`;
      const path = join(directory, storedName);
      if (this.db.prepare('SELECT id FROM labels WHERE path=? AND hash<>?').get(path, hash)) continue;
      try { await lstat(path); continue; }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      // Journal the destination before creating any file, including empty/partial writes.
      if (labelId !== undefined) {
        this.db.prepare("UPDATE labels SET storedName=?,path=?,fileStatus='pending' WHERE id=?").run(storedName, path, labelId);
      } else {
        labelId = Number(this.db.prepare('INSERT INTO labels(originalName,storedName,path,hash,importedAt,sourceType) VALUES (?,?,?,?,?,?)')
          .run(originalName, storedName, path, hash, new Date().toISOString(), sourceType).lastInsertRowid);
      }
      this.link(importId, labelId);
      let handle;
      try { handle = await open(path, 'wx'); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') continue;
        throw error;
      }
      try {
        await handle.writeFile(content);
        await handle.sync();
        this.db.exec('BEGIN IMMEDIATE');
        try {
          this.db.prepare("UPDATE labels SET fileStatus='available' WHERE id=?").run(labelId);
          this.db.prepare('UPDATE imports SET saved=saved+1 WHERE id=?').run(importId);
          this.db.exec('COMMIT');
        } catch (error) { this.db.exec('ROLLBACK'); throw error; }
        return { duplicate: false, storedName };
      } catch (error) {
        this.db.prepare("UPDATE labels SET fileStatus='error' WHERE id=?").run(labelId);
        throw error;
      } finally { await handle.close(); }
    }
    throw new Error('Não foi possível gerar um nome livre para a etiqueta.');
  }

  private async checkFile(label: Label, expectedSize?: number): Promise<boolean> {
    try {
      const info = await lstat(label.path);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 128 * 1024 * 1024 || (expectedSize !== undefined && info.size !== expectedSize)) return false;
      return createHash('sha256').update(await readFile(label.path)).digest('hex') === label.hash;
    } catch { return false; }
  }

  async savePdf(directory: string, name: string, content: Buffer, importId: number, widthMm: number, heightMm: number): Promise<{ duplicate: boolean; storedName: string }> {
    const result = await this.save(directory, name, content, importId, 'pdf');
    const hash = createHash('sha256').update(content).digest('hex');
    this.db.prepare("UPDATE labels SET sourceType='pdf',conversionStatus='ready',conversionError=NULL,pdfPath=path,pdfHash=hash,pdfKey=?,pdfWidthMm=?,pdfHeightMm=?,pdfDpmm=NULL WHERE hash=?")
      .run(`original-pdf:${hash}`, widthMm, heightMm, hash);
    return result;
  }

  async reconcile(): Promise<void> {
    const labels = this.db.prepare('SELECT * FROM labels').all() as unknown as Label[];
    for (const label of labels) {
      const healthy = await this.checkFile(label);
      let status: Label['fileStatus'] = healthy ? 'available' : 'error';
      if (!healthy) {
        try { await lstat(label.path); }
        catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') status = 'missing'; }
      }
      if (healthy && label.fileStatus === 'pending') {
        this.db.prepare("UPDATE imports SET saved=saved+1 WHERE status='extracting' AND id IN (SELECT importId FROM import_labels WHERE labelId=?)").run(label.id);
      }
      this.db.prepare('UPDATE labels SET fileStatus=? WHERE id=?').run(status, label.id);
      if (healthy && label.sourceType === 'pdf') {
        this.db.prepare("UPDATE labels SET conversionStatus='ready',conversionError=NULL,pdfPath=path,pdfHash=hash WHERE id=?").run(label.id);
      }
    }
    this.db.prepare("UPDATE imports SET status='failed',error='Importação interrompida; os arquivos concluídos foram preservados.' WHERE status='extracting'").run();
  }
}
