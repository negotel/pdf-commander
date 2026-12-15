import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readdir, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { ConversionProgress, ImportProgress, WorkspaceFile, WorkspaceOpenResult, WorkspaceState } from '../../shared/types';
import type { ImportService } from './ImportService';
import type { PdfService } from './PdfService';
import type { StorageService } from './StorageService';

interface FileRow { id: number; workspaceId: number; name: string; hash: string | null; importId: number | null; lastOpenedAt: string | null; folder: string }

export class WorkspaceService {
  private busy = false;
  constructor(private readonly db: DatabaseSync, private readonly storage: StorageService, private readonly importer: ImportService, private readonly pdf: PdfService) {}
  get isBusy(): boolean { return this.busy; }

  private currentFolder(): string | null {
    const row = this.db.prepare("SELECT value FROM settings WHERE key='workspacePath'").get();
    return row ? String(row.value) : null;
  }

  private setCurrent(folder: string): void {
    this.db.prepare("INSERT INTO settings(key,value) VALUES ('workspacePath',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(folder);
  }

  async choose(folder: string): Promise<WorkspaceState> {
    if (this.busy) throw new Error('Aguarde o arquivo terminar de abrir.');
    const canonical = await realpath(folder);
    if (!(await lstat(canonical)).isDirectory()) throw new Error('Escolha uma pasta válida.');
    const output = join(canonical, '.etiquetas');
    await mkdir(output, { recursive: true });
    if ((await lstat(output)).isSymbolicLink()) throw new Error('A pasta de etiquetas não pode ser um atalho.');
    await this.storage.setDirectory(output);
    this.db.prepare('INSERT OR IGNORE INTO workspaces(path) VALUES (?)').run(canonical);
    this.setCurrent(canonical);
    return this.getState();
  }

  private async inspect(row: FileRow): Promise<WorkspaceFile | null> {
    try {
      // Names are registered by directory enumeration, never accepted as paths from IPC.
      const path = join(row.folder, row.name);
      const info = await lstat(path);
      if (!info.isFile() || info.isSymbolicLink() || !/\.zip$/i.test(row.name)) return null;
      const canonical = await realpath(path);
      const rel = relative(row.folder, canonical);
      if (isAbsolute(rel) || rel.startsWith('..')) return null;
      return { id: row.id, name: row.name, folder: row.folder, size: info.size, modifiedAt: info.mtime.toISOString(), lastOpenedAt: row.lastOpenedAt, importId: row.importId };
    } catch { return null; }
  }

  async getState(): Promise<WorkspaceState> {
    const folder = this.currentFolder();
    const files: WorkspaceFile[] = [];
    let error: string | null = null;
    if (folder) {
      try {
        const canonical = await realpath(folder);
        if (canonical !== folder) throw new Error('A pasta foi movida. Escolha-a novamente.');
        this.db.prepare('INSERT OR IGNORE INTO workspaces(path) VALUES (?)').run(folder);
        const workspaceId = Number(this.db.prepare('SELECT id FROM workspaces WHERE path=?').get(folder)!.id);
        const entries = await readdir(folder, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile() || !/\.zip$/i.test(entry.name)) continue;
          this.db.prepare('INSERT OR IGNORE INTO workspace_files(workspaceId,name) VALUES (?,?)').run(workspaceId, entry.name);
          const row = this.db.prepare('SELECT *,? AS folder FROM workspace_files WHERE workspaceId=? AND name=?').get(folder, workspaceId, entry.name) as unknown as FileRow;
          const file = await this.inspect(row);
          if (file) files.push(file);
        }
        files.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true }));
      } catch (cause) { error = cause instanceof Error ? cause.message : 'Não foi possível acessar esta pasta.'; }
    }
    const recent: WorkspaceFile[] = [];
    const rows = this.db.prepare('SELECT f.*,w.path AS folder FROM workspace_files f JOIN workspaces w ON w.id=f.workspaceId WHERE f.lastOpenedAt IS NOT NULL ORDER BY f.lastOpenedAt DESC').all() as unknown as FileRow[];
    for (const row of rows) {
      const file = await this.inspect(row);
      if (file) recent.push(file);
      if (recent.length === 12) break;
    }
    return { folder, files, recent, error };
  }

  async open(id: unknown, onImport: (progress: ImportProgress) => void, onConversion: (progress: ConversionProgress) => void): Promise<WorkspaceOpenResult> {
    if (this.busy) throw new Error('Já existe um arquivo sendo aberto.');
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) throw new Error('Arquivo inválido.');
    const row = this.db.prepare('SELECT f.*,w.path AS folder FROM workspace_files f JOIN workspaces w ON w.id=f.workspaceId WHERE f.id=?').get(id) as unknown as FileRow | undefined;
    if (!row) throw new Error('Arquivo não encontrado. Atualize a pasta.');
    this.busy = true;
    try {
      const file = await this.inspect(row);
      if (!file) throw new Error('Esse arquivo não existe mais na pasta. Atualize a lista.');
      if (file.size > 512 * 1024 * 1024) throw new Error('O arquivo excede o tamanho máximo permitido.');
      const path = join(row.folder, row.name);
      const hash = createHash('sha256');
      let bytes = 0;
      for await (const chunk of createReadStream(path)) {
        bytes += chunk.length;
        if (bytes > 512 * 1024 * 1024) throw new Error('O arquivo excede o tamanho máximo permitido.');
        hash.update(chunk);
      }
      const digest = hash.digest('hex');
      const previous = row.importId === null ? null : this.db.prepare('SELECT status,processingVersion FROM imports WHERE id=?').get(row.importId);
      const missing = row.importId === null ? true : this.db.prepare("SELECT count(*) AS count FROM labels l JOIN import_labels i ON i.labelId=l.id WHERE i.importId=? AND l.fileStatus<>'available'").get(row.importId)?.count;
      if (digest === row.hash && previous?.status === 'completed' && Number(previous.processingVersion) >= 2 && !Number(missing)) {
        const openedAt = new Date().toISOString();
        this.db.prepare('UPDATE workspace_files SET lastOpenedAt=? WHERE id=?').run(openedAt, row.id);
        this.setCurrent(row.folder);
        return { file: { ...file, lastOpenedAt: openedAt }, importId: row.importId!, reused: true, error: null };
      }
      const output = join(row.folder, '.etiquetas');
      await mkdir(output, { recursive: true });
      if ((await lstat(output)).isSymbolicLink()) throw new Error('A pasta de etiquetas não pode ser um atalho.');
      await this.storage.setDirectory(output);
      const imported = await this.importer.run(path, onImport);
      const after = await lstat(path);
      if (after.size !== file.size || after.mtime.toISOString() !== file.modifiedAt) throw new Error('O ZIP foi alterado enquanto era aberto. Atualize a pasta e abra novamente.');
      const openedAt = new Date().toISOString();
      this.db.prepare('UPDATE workspace_files SET hash=?,importId=?,lastOpenedAt=? WHERE id=?').run(digest, imported.id, openedAt, row.id);
      this.setCurrent(row.folder);
      if (this.pdf.getSettings().autoConvert) await this.pdf.convert({ importId: imported.id }, onConversion);
      return { file: { ...file, importId: imported.id, lastOpenedAt: openedAt }, importId: imported.id, reused: false, error: imported.error ?? null };
    } finally { this.busy = false; }
  }
}
