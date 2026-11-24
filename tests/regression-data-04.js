const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-'));
app.setPath('userData', profile);
require('../main.js');
app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  const probe = async function(){await window.electronAPI.saveStudyData({version:1,fixture:'previous'});await window.electronAPI.saveStudyData({version:1,fixture:'current'});return {saved:true};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"saved":true});
  const backup = JSON.parse(fs.readFileSync(path.join(profile, 'docly_study_store.bak'), 'utf8'));
  assert.equal(backup.fixture, 'previous');
  console.log('PASS DATA-04');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
