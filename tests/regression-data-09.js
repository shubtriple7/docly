const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const {computeDocumentFingerprint}=await import(new URL('src/core/study-store.js',location.href).href);const a=new Uint8Array(70000);const b=a.slice();b[69999]=1;return (await computeDocumentFingerprint(a))!==(await computeDocumentFingerprint(b));};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, true);
  console.log('PASS DATA-09');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
