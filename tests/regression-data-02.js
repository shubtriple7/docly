const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;d.createNewDocument('docx','Export fixture.docx');let downloads=0;const notices=[];d.downloadBlob=()=>downloads++;d.toasts.show=(message,kind)=>notices.push(kind);await d.commands.get('file.export-docx').run();return {downloads,notices};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"downloads":0,"notices":["warning"]});
  console.log('PASS DATA-02');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
