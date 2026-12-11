const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const fixture = process.env.DOCLY_FULL_SAVE_FIXTURE;
assert.match(fixture || '', /^[A-Z]:\\Docly-fixture$/i);
const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'vhd-save-')));
const destination = path.join(fixture, 'original.pdf');
const reserve = path.join(fixture, 'reserve.bin');
const original = Buffer.alloc(2 * 1024 * 1024, 0x61);
const replacement = 12 * 1024 * 1024;
const free = () => {
  const volume = fs.statfsSync(fixture);
  return volume.bavail * volume.bsize;
};

assert.deepEqual(fs.readdirSync(fixture), [], 'Only a fresh isolated test folder may be filled');
assert.ok(free() <= 128 * 1024 * 1024, 'Test volume exceeds the disposable VHD size');
fs.writeFileSync(destination, original, { flag: 'wx', flush: true });
dialog.showSaveDialog = async () => ({ canceled: false, filePath: destination });
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const save = () => win.webContents.executeJavaScript(`
    electronAPI.saveFileDialog('original.pdf').then((target) =>
      electronAPI.saveFileBytes(target, new Uint8Array(${replacement}).fill(0x62)))
  `);
  const hold = Buffer.alloc(1024 * 1024, 0xcc);
  const fill = (headroom) => {
    const fd = fs.openSync(reserve, 'wx');
    try {
      while (free() > headroom + hold.length) fs.writeSync(fd, hold);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  };
  const expectFull = async () => {
    const available = free();
    const result = await save();
    assert.equal(result.success, false);
    assert.match(result.error, /not enough space/i);
    assert.deepEqual(fs.readFileSync(destination), original);
    assert.equal(fs.readdirSync(fixture).some((name) => name.endsWith('.tmp')), false);
    return available;
  };
  const backups = () => fs.readdirSync(fixture).filter((name) => name.startsWith('.docly-backup-'));
  try {
    fill(0);
    const backupFailure = await expectFull();
    assert.equal(backups().length, 0, 'The first case must fail before committing a backup');
    fs.unlinkSync(reserve);
    fill(5 * 1024 * 1024);
    const replacementFailure = await expectFull();
    const files = backups();
    assert.equal(files.length, 1, 'The second case must commit its backup before replacement fails');
    assert.deepEqual(fs.readFileSync(path.join(fixture, files[0])), original);
    fs.unlinkSync(reserve);
    assert.equal((await save()).success, true);
    assert.deepEqual(fs.readFileSync(destination), Buffer.alloc(replacement, 0x62));
    console.log(JSON.stringify({ passed: true, backupFailure, replacementFailure, retry: 'saved' }));
  } finally {
    fs.rmSync(reserve, { force: true });
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
