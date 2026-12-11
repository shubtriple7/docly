const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'recovery-title-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const state = await win.webContents.executeJavaScript(`
    (() => {
      const title = 'Notes <em>draft</em>.pdf';
      docly.sessionManager.showRecoveryPrompt({
        documents: [{ title, type: 'pdf', zoomLevel: 100, isModified: true }]
      });
      const list = document.querySelector('#session-recovery-list');
      return { title: list.textContent.includes(title), elements: list.querySelectorAll('em').length };
    })()
  `);
  assert.deepEqual(state, { title: true, elements: 0 });
  console.log('PASS P1-08: the recovery list displays document titles literally.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
