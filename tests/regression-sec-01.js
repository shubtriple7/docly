const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'docly-sec-01-'));
app.setPath('userData', profile);
const input = path.join(profile, 'selected.txt');
const output = path.join(profile, 'saved.txt');
fs.writeFileSync(input, 'selected');
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [input] });
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const api = window.electronAPI;
      const opened = await api.openFileDialog();
      const reopened = await api.readFileBytes(opened.filePath);
      const target = await api.saveFileDialog('saved.txt');
      const saved = await api.saveFileBytes(target, new Uint8Array([79, 75]));
      return { reopened: reopened.success, saved: saved.success };
    })()
  `);
  assert.deepEqual(result, { reopened: true, saved: true });
  assert.equal(fs.readFileSync(output, 'utf8'), 'OK');
  const grants = JSON.parse(fs.readFileSync(path.join(profile, 'document-grants.json'), 'utf8'));
  assert.deepEqual(grants, [input, output]);
  console.log('PASS SEC-01: native selections authorize and persist document access.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
