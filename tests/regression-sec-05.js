const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdtempSync, readdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { app, BrowserWindow } = require('electron');

const profile = mkdtempSync(path.join(tmpdir(), 'docly-sec-05-'));
app.setPath('userData', profile);
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const key = 'Example notes - café.pdf';
      const data = [[1, 2, 3]];
      return {
        saved: await window.electronAPI.saveEmbeddings(key, data),
        loaded: await window.electronAPI.getEmbeddings(key)
      };
    })()
  `);
  assert.deepEqual(result, { saved: { success: true }, loaded: [[1, 2, 3]] });
  const entries = readdirSync(path.join(profile, 'embeddings'));
  assert.equal(entries.length, 1);
  assert.match(entries[0], /^[a-f0-9]{64}\.json$/);
  console.log('PASS SEC-05: embedding cache keys round-trip through opaque storage names.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
