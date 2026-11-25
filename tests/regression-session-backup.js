const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'session-backup-'));
app.setPath('userData', profile);
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const run = (script) => win.webContents.executeJavaScript(script);
  assert.deepEqual(await run('electronAPI.saveSession({ version: 1, documents: [{ title: "Previous" }] })'), { success: true });
  assert.deepEqual(await run('electronAPI.saveSession({ version: 1, documents: [{ title: "Current" }] })'), { success: true });
  const journal = path.join(profile, 'session_journal.json');
  fs.writeFileSync(journal, '{broken fixture');
  assert.equal((await run('electronAPI.getSession()'))?.documents?.[0]?.title, 'Previous');
  assert.deepEqual(await run('electronAPI.clearSession()'), { success: true });
  assert.equal(await run('electronAPI.getSession()'), null);
  console.log('PASS: the previous journal survives corruption, and discard clears both generations.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
