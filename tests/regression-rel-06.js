const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;d.toasts.show('Dismiss fixture','info',10000);const toast=[...document.querySelectorAll('.docly-toast')].find(x=>x.textContent.includes('Dismiss fixture'));toast.querySelector('button').click();return !toast.isConnected;};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, true);
  console.log('PASS REL-06');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
