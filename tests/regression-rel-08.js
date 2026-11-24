const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;let cancelled=false;d.pdfViewer.renderTasks.set(99,{cancel(){cancelled=true;}});const p=await PDFLib.PDFDocument.create();p.addPage().drawText('New document fixture');await d.openFileFromBytes('new.pdf',await p.save());return {cancelled,stale:d.pdfViewer.renderTasks.has(99)};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"cancelled":true,"stale":false});
  console.log('PASS REL-08');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
