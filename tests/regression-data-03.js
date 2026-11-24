const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const notices=[];d.toasts.show=(text,kind)=>notices.push(kind);for(const name of ['fixture.docx','fixture.xlsx','fixture.pptx','fixture.csv']) await d.openFileFromBytes(name,new Uint8Array([65]));return {tabs:d.openDocuments.length,notices};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"tabs":0,"notices":["warning","warning","warning","warning"]});
  console.log('PASS DATA-03');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
