const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, BrowserWindow, dialog } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'locked-save-'));
app.setPath('userData', profile);
const output = path.join(profile, 'locked.pdf');
fs.writeFileSync(output, 'previous bytes');
let destination = output;
dialog.showSaveDialog = async () => ({ canceled: false, filePath: destination });
require('../main.js');

async function lockFile() {
  const command = [
    '$file = [IO.File]::Open($env:DOCLY_LOCKED_FIXTURE, "Open", "Read", "Read")',
    'try { [Console]::WriteLine("READY"); [void][Console]::ReadLine() } finally { $file.Dispose() }'
  ].join('; ');
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    env: { ...process.env, DOCLY_LOCKED_FIXTURE: output },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit']
  });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Could not lock the fixture')), 5000);
      child.once('error', (error) => { clearTimeout(timer); reject(error); });
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error('Lock exited: ' + code)); });
      child.stdout.on('data', (bytes) => {
        if (String(bytes).includes('READY')) { clearTimeout(timer); resolve(); }
      });
    });
    return child;
  } catch (error) {
    child.kill();
    throw error;
  }
}

app.whenReady().then(async () => {
  if (process.platform !== 'win32') throw new Error('This test requires the Windows file sharing API');
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const save = () => win.webContents.executeJavaScript(`
      electronAPI.saveFileDialog('locked.pdf').then((target) =>
        electronAPI.saveFileBytes(target, new Uint8Array([1, 2, 3])))
  `);
  const lock = await lockFile();
  try {
    const result = await save();
    assert.equal(result.success, false);
    assert.equal(fs.readFileSync(output, 'utf8'), 'previous bytes');
    assert.equal(fs.readdirSync(profile).some((name) => name.endsWith('.tmp')), false);
    assert.match(result.error, /locked|read-only|permission/i);
    assert.match(result.error, /close|different/i);
  } finally {
    const exit = new Promise((resolve) => lock.once('exit', resolve));
    lock.stdin.end('\n');
    await exit;
  }
  fs.chmodSync(output, 0o444);
  try {
    const readOnly = await save();
    assert.equal(readOnly.success, false);
    assert.match(readOnly.error, /locked|read-only|permission/i);
    assert.equal(fs.readFileSync(output, 'utf8'), 'previous bytes');
  } finally {
    fs.chmodSync(output, 0o644);
  }

  const longFolder = path.join(profile, ...Array.from({ length: 4 }, () => '資料'.repeat(32)));
  fs.mkdirSync(longFolder, { recursive: true });
  destination = path.join(longFolder, 'résumé.pdf');
  assert.ok(destination.length > 260);
  const longSave = await save();
  assert.equal(longSave.success, true, longSave.error);
  assert.deepEqual(fs.readFileSync(destination), Buffer.from([1, 2, 3]));
  console.log('PASS P1-09: locked and read-only originals are preserved, and long Unicode paths save.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
