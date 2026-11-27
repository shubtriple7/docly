const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'study-recovery-'));
app.setPath('userData', profile);
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const run = (script) => win.webContents.executeJavaScript(script);
  assert.deepEqual(await run('electronAPI.saveStudyData({ version: 1 })'), { success: true });
  assert.deepEqual(await run('electronAPI.saveStudyData({ version: 2 })'), { success: true });
  assert.deepEqual(await run('electronAPI.getStudyData()'), { version: 2 });
  fs.renameSync(path.join(profile, 'docly_study_store.json'), path.join(profile, 'displaced.json'));
  assert.deepEqual(await run('electronAPI.getStudyData()'), { version: 1 });
  console.log('PASS P1-02: study recovery opens the backup when the primary is missing.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
