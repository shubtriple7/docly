const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const office = require('./office-fixture');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const doc = await d.openFileFromBytes('preview.docx', new Uint8Array(${JSON.stringify([...office('docx')])}));
      const buttons = ['save', 'undo', 'redo'].map((name) => document.getElementById('qa-' + name + '-btn'));
      const bound = buttons.map((button) => button.dataset.command ?? null);
      const preview = buttons.map((button) => button.disabled);
      d.tabManager.closeDocument(doc.id);
      d.createNewDocument('docx', 'Editable.docx');
      return { bound, preview, editable: buttons.map((button) => button.disabled) };
    })()
  `);
  assert.deepEqual(result, {
    bound: ['file.save', 'edit.undo', 'edit.redo'],
    preview: [false, true, true],
    editable: [false, false, false]
  });
  console.log('PASS: quick-access Save, Undo and Redo follow the registry and preview state.');
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
