const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (() => {
      const d = window.docly;
      const open = document.getElementById('btn-file-tab-open');
      const overlay = document.getElementById('file-menu-overlay');
      let picks = 0;
      d.openFileDialogPrompt = () => { picks++; };
      overlay.classList.remove('hidden');
      open.click();
      return { bound: d.commands.boundElements.get(open), picks, closed: overlay.classList.contains('hidden') };
    })()
  `);
  assert.deepEqual(result, { bound: 'file.open', picks: 1, closed: true });
  console.log('PASS: backstage Open uses the shared command and invokes the picker once.');
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
