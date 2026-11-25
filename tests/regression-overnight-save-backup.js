const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'save-backup-'));
app.setPath('userData', profile);
const output = path.join(profile, 'report.pdf');
const blocked = path.join(profile, 'blocked.pdf');
fs.mkdirSync(blocked);
fs.writeFileSync(path.join(blocked, 'original.txt'), 'keep');
const previous = Buffer.from('previous document bytes');
const next = Buffer.from('replacement document bytes');
fs.writeFileSync(output, previous);
let selected = output;
dialog.showSaveDialog = async () => ({ canceled: false, filePath: selected });
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const save = () => win.webContents.executeJavaScript(
    'electronAPI.saveFileDialog("report.pdf").then(target => electronAPI.saveFileBytes(target, new Uint8Array(' +
    JSON.stringify([...next]) + ')))'
  );
  assert.equal((await save()).success, true);
  assert.deepEqual(fs.readFileSync(output), next);
  const backups = fs.readdirSync(profile).filter((name) => /^\.docly-backup-.*\.pdf$/.test(name));
  assert.equal(backups.length, 1);
  assert.deepEqual(fs.readFileSync(path.join(profile, backups[0])), previous);
  const rename = fs.renameSync;
  let replaced = false;
  fs.renameSync = (temp, target) => {
    if (target === output && path.dirname(temp) === profile) {
      const error = new Error('Injected full volume at replacement');
      error.code = 'ENOSPC';
      replaced = true;
      throw error;
    }
    return rename(temp, target);
  };
  try {
    const full = await save();
    assert.equal(replaced, true);
    assert.equal(full.success, false);
    assert.match(full.error, /not enough space/i);
    assert.deepEqual(fs.readFileSync(output), next);
    assert.equal(fs.readdirSync(profile).some((name) => name.endsWith('.tmp')), false);
  } finally {
    fs.renameSync = rename;
  }

  selected = blocked;
  const failed = await save();
  assert.equal(failed.success, false);
  assert.match(failed.error, /regular file/i);
  assert.equal(fs.readFileSync(path.join(blocked, 'original.txt'), 'utf8'), 'keep');
  assert.equal(fs.readdirSync(profile).some((name) => name.endsWith('.tmp')), false);
  console.log('PASS P1-03: overwrite keeps the original bytes and rejects a folder.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
