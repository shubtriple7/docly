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
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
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
  const lock = await lockFile();
  try {
    const result = await win.webContents.executeJavaScript(`
      electronAPI.saveFileDialog('locked.pdf').then((target) =>
        electronAPI.saveFileBytes(target, new Uint8Array([1, 2, 3])))
    `);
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
  console.log('PASS P1-09: a real Windows file lock keeps the original and reports what to try.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
