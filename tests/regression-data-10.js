const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const p=await PDFLib.PDFDocument.create();p.addPage().drawText('Restore fixture');const doc=await d.openFileFromBytes('recovery.pdf',await p.save());const session=d.sessionManager.getSessionSnapshot();d.tabManager.closeDocument(doc.id);d.pdfViewer.pdfDoc=null;await d.sessionManager.restoreSession(session);return {title:d.getActiveDocument()?.title,pages:d.pdfViewer.pdfDoc?.numPages ?? null};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"title":"recovery.pdf","pages":1});
  console.log('PASS DATA-10');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
