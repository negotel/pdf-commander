import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { ZipFile } from 'yazl';
import { openDatabase } from '../src/main/database/Database';
import { StorageService } from '../src/main/services/StorageService';
import { ImportService } from '../src/main/services/ImportService';
import { ZplService } from '../src/main/services/ZplService';
import type { ImportLimits } from '../src/shared/types';

const zpl = (value: string) => Buffer.from(`~DGR:DEMO.GRF,1,1,80\n^XA^FO0,0^FD${value}^FS^XZ`);

async function zip(entries: { name: string; data: Buffer; mode?: number }[]): Promise<Buffer> {
  const archive = new ZipFile();
  for (const entry of entries) archive.addBuffer(entry.data, entry.name, { compress: false, mode: entry.mode });
  archive.end();
  const chunks: Buffer[] = [];
  for await (const chunk of archive.outputStream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

async function fixture(run: (context: {
  root: string; directory: string; storage: StorageService; importer: ImportService;
  db: ReturnType<typeof openDatabase>;
  importData(data: Buffer): ReturnType<ImportService['run']>;
  limits(value: Partial<ImportLimits>): Promise<void>;
}) => Promise<void>) {
  const root = await mkdtemp(join(tmpdir(), 'zpl-test-'));
  const directory = join(root, 'labels');
  await mkdir(directory);
  const db = openDatabase(join(root, 'labels.sqlite'));
  const storage = new StorageService(db);
  await storage.setDirectory(directory);
  const config = join(root, 'limits.json');
  const importer = new ImportService(storage, config);
  try {
    await run({ root, directory, storage, importer, db,
      importData: async (data) => { const path = join(root, 'input.zip'); await writeFile(path, data); return importer.run(path, () => {}); },
      limits: async (value) => { await writeFile(config, JSON.stringify(value)); }
    });
  } finally { db.close(); await rm(root, { recursive: true, force: true }); }
}

test('raiz, subpastas e ZIPs aninhados: preserva bytes, deduplica e renomeia colisões', async () => {
  await fixture(async ({ storage, importData, directory }) => {
    const third = await zip([{ name: 'label.txt', data: zpl('B') }]);
    const second = await zip([{ name: 'nested/deep.zip', data: third }, { name: 'duplicada.txt', data: zpl('A') }]);
    const input = await zip([
      { name: 'label.txt', data: zpl('A') },
      { name: 'pasta/arquivo.zip', data: second },
      { name: 'ignorado.txt', data: Buffer.from('texto comum') },
      { name: 'ignorado.png', data: Buffer.from('imagem') }
    ]);
    await writeFile(join(directory, 'label.txt'), 'arquivo preexistente');
    const result = await importData(input);
    assert.equal(result.phase, 'completed');
    assert.equal(result.saved, 2);
    assert.equal(result.duplicates, 1);
    assert.equal(result.processed, 4);
    assert.equal(result.skipped, 2);
    const labels = storage.getLibrary().labels;
    assert.equal(labels.length, 2);
    assert.deepEqual(new Set(labels.map((label) => label.storedName)), new Set(['label_1.txt', 'label_2.txt']));
    for (const label of labels) assert.deepEqual(await readFile(label.path), label.storedName === 'label_1.txt' ? zpl('A') : zpl('B'));
    assert.equal(await readFile(join(directory, 'label.txt'), 'utf8'), 'arquivo preexistente');
    const repeated = await importData(input);
    assert.equal(repeated.saved, 0);
    assert.equal(repeated.duplicates, 3);
    assert.equal(storage.getLibrary().labels.length, 2);
    assert.equal(storage.getLibrary().memberships.length, 4);
  });
});

test('SQLite persiste configuração, etiquetas e histórico após reabrir', async () => {
  const root = await mkdtemp(join(tmpdir(), 'zpl-persist-'));
  const path = join(root, 'db.sqlite');
  let db = openDatabase(path);
  try {
    const first = new StorageService(db);
    await first.setDirectory(root);
    const id = first.beginImport('lote.zip');
    await first.save(root, 'uma.txt', zpl('persistente'), id);
    db.close();
    db = openDatabase(path);
    const second = new StorageService(db);
    await second.reconcile();
    const library = second.getLibrary();
    assert.equal(library.labels.length, 1);
    assert.equal(library.labels[0].fileStatus, 'available');
    assert.ok(library.storagePath);
    assert.equal(library.imports[0].status, 'failed');
    assert.equal(library.imports[0].saved, 1);
  } finally { db.close(); await rm(root, { recursive: true, force: true }); }
});

test('reconcilia arquivo removido e reimportação recupera o mesmo registro', async () => {
  await fixture(async ({ storage, importData }) => {
    const input = await zip([{ name: 'label.txt', data: zpl('A') }]);
    await importData(input);
    const previous = storage.getLibrary().labels[0];
    await rm(previous.path);
    await storage.reconcile();
    assert.equal(storage.getLibrary().labels[0].fileStatus, 'missing');
    const result = await importData(input);
    assert.equal(result.saved, 1);
    assert.equal(storage.getLibrary().labels[0].id, previous.id);
    assert.equal(storage.getLibrary().labels[0].fileStatus, 'available');
  });
});

test('detecta conteúdo adulterado e preserva arquivo existente ao recuperar', async () => {
  await fixture(async ({ storage, importData }) => {
    const input = await zip([{ name: 'label.txt', data: zpl('A') }]);
    await importData(input);
    const previous = storage.getLibrary().labels[0];
    await writeFile(previous.path, 'adulterado');
    await storage.reconcile();
    assert.equal(storage.getLibrary().labels[0].fileStatus, 'error');
    await importData(input);
    assert.equal(await readFile(previous.path, 'utf8'), 'adulterado');
    assert.equal(storage.getLibrary().labels[0].storedName, 'label_1.txt');
  });
});

test('rejeita ZIP Slip antes de gravar etiquetas', async () => {
  await fixture(async ({ storage, importData }) => {
    const input = await zip([{ name: 'aa/bad.txt', data: zpl('A') }]);
    const malicious = Buffer.from(input.toString('latin1').replaceAll('aa/bad.txt', '../bad.txt'), 'latin1');
    const result = await importData(malicious);
    assert.equal(result.phase, 'failed');
    assert.equal(storage.getLibrary().labels.length, 0);
  });
});

test('rejeita symlinks, nomes reservados e fluxos NTFS', async () => {
  await fixture(async ({ importData }) => {
    for (const entry of [
      { name: 'link.txt', data: zpl('A'), mode: 0o120777 },
      { name: 'CON.txt', data: zpl('A') },
      { name: 'bad:stream.txt', data: zpl('A') }
    ]) assert.equal((await importData(await zip([entry]))).phase, 'failed');
  });
});

test('rejeita CRC inválido e ZIP aninhado corrompido', async () => {
  await fixture(async ({ importData }) => {
    const input = await zip([{ name: 'label.txt', data: zpl('A') }]);
    const position = input.indexOf(zpl('A'));
    assert.ok(position > 0);
    input[position] ^= 1;
    const crcResult = await importData(input);
    assert.equal(crcResult.phase, 'failed');
    assert.match(crcResult.error!, /CRC/);
    assert.equal((await importData(await zip([{ name: 'bad.zip', data: Buffer.from('corrompido') }]))).phase, 'failed');
  });
});

test('limites de profundidade, entradas e bytes são globais nos ZIPs aninhados', async () => {
  await fixture(async ({ importData, limits }) => {
    const child = await zip([{ name: 'label.txt', data: zpl('A') }]);
    const nested = await zip([{ name: 'child.zip', data: child }]);
    await limits({ maxDepth: 1 });
    assert.match((await importData(await zip([{ name: 'nested.zip', data: nested }]))).error!, /Profundidade/);
    await limits({ maxEntries: 1 });
    assert.match((await importData(nested)).error!, /entradas/);
    await limits({ maxTotalBytes: child.length + 1 });
    assert.match((await importData(nested)).error!, /bytes/);
    await limits({ maxEntryBytes: 4 });
    assert.match((await importData(child)).error!, /limite/);
    await limits({ maxArchiveBytes: 4 });
    assert.match((await importData(child)).error!, /tamanho/);
  });
});

test('limite de razão de compressão rejeita ZIP bomb', async () => {
  await fixture(async ({ importData }) => {
    const archive = new ZipFile();
    archive.addBuffer(Buffer.alloc(1024 * 1024, 65), 'bomb.txt');
    archive.end();
    const chunks: Buffer[] = [];
    for await (const chunk of archive.outputStream) chunks.push(chunk);
    const result = await importData(Buffer.concat(chunks));
    assert.equal(result.phase, 'failed');
    assert.match(result.error!, /compressão/);
  });
});

test('falha mantém etiquetas já concluídas e registra histórico parcial', async () => {
  await fixture(async ({ storage, importData }) => {
    const result = await importData(await zip([{ name: 'ok.txt', data: zpl('A') }, { name: 'bad.zip', data: Buffer.from('inválido') }]));
    assert.equal(result.phase, 'failed');
    assert.equal(result.saved, 1);
    assert.equal(storage.getLibrary().labels.length, 1);
    assert.equal(storage.getLibrary().imports[0].status, 'failed');
    assert.equal(storage.getLibrary().imports[0].saved, 1);
  });
});

test('configuração inválida não desabilita limites', async () => {
  await fixture(async ({ importData, limits }) => {
    const input = await zip([{ name: 'a.txt', data: zpl('A') }]);
    for (const value of [0, -1, Infinity, 1.5]) {
      await limits({ maxEntries: value });
      assert.equal((await importData(input)).phase, 'failed');
    }
  });
});

test('valida pares XA/XZ sem remover gráficos anteriores à etiqueta', () => {
  const validator = new ZplService();
  assert.equal(validator.isZpl(zpl('A')), true);
  assert.equal(validator.isZpl(Buffer.from('~DGR:DEMO.GRF,1,1,:Z64:AAAA:0000\n^XA^XGR:DEMO.GRF,1,1^FS^XZ')), true);
  for (const content of ['texto', '^XA', '^XZ^XA', '^XA^XA^XZ^XZ', '^XA\0^XZ']) assert.equal(validator.isZpl(Buffer.from(content)), false);
});
