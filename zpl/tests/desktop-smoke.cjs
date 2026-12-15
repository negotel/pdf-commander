const { app, dialog } = require('electron');
const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');

const directory = mkdtempSync(join(tmpdir(), 'zpl-desktop-test-'));
const storage = join(directory, 'storage');
mkdirSync(storage);
const zipPath = join(directory, 'sample.zip');
const fixture = (async () => {
  const archive = new (require('yazl').ZipFile)();
  archive.addBuffer(Buffer.from('^XA^FO0,0^FDTeste^FS^XZ'), 'label.txt');
  archive.addBuffer(Buffer.from('^XA^FO0,0^FDTeste^FS^XZ'), 'folder/duplicate.txt');
  archive.end();
  const chunks = [];
  for await (const chunk of archive.outputStream) chunks.push(chunk);
  writeFileSync(zipPath, Buffer.concat(chunks));
})();
const paths = [storage, zipPath, zipPath];
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [paths.shift()] });
app.setPath('userData', directory);
const timer = setTimeout(() => { console.error('Desktop smoke: timeout'); app.exit(1); }, 20000);
app.on('browser-window-created', (_event, window) => {
  window.hide();
  window.webContents.once('did-finish-load', async () => {
    try {
      await fixture;
      const result = await window.webContents.executeJavaScript(`(async () => ({
        node: typeof require,
        info: await window.desktop.getAppInfo(),
        library: await window.desktop.getLibrary(),
        text: document.body.innerText
      }))()`);
      assert.equal(result.node, 'undefined');
      assert.ok(result.info.version);
      assert.deepEqual(result.library.labels, []);
      assert.match(result.text, /Gerenciador de etiquetas/);
      const imported = await window.webContents.executeJavaScript(`(async () => {
        await window.desktop.chooseStorage();
        const first = await window.desktop.importZip();
        const repeated = await window.desktop.importZip();
        return {first, repeated, library: await window.desktop.getLibrary()};
      })()`);
      assert.equal(imported.first.phase, 'completed');
      assert.equal(imported.first.saved, 1);
      assert.equal(imported.first.duplicates, 1);
      assert.equal(imported.repeated.saved, 0);
      assert.equal(imported.repeated.duplicates, 2);
      assert.equal(imported.library.labels.length, 1);
      console.log('Desktop smoke: Electron + SQLite + preload + IPC + React + importação/reimportação OK');
      clearTimeout(timer);
      app.quit();
    } catch (error) {
      console.error(error);
      clearTimeout(timer);
      app.exit(1);
    }
  });
});
app.on('quit', () => {
  try { rmSync(directory, { recursive: true, force: true }); } catch { /* OS may release handles after process exit. */ }
});
require('../dist/main/index.js');
