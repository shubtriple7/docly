const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const p=await PDFLib.PDFDocument.create();p.addPage().drawText('Zoom fixture');const bytes=await p.save();d.store.setState({zoomLevel:100});d.pdfViewer.onZoomChanged(150);await d.openFileFromBytes('next.pdf',bytes);await new Promise(resolve=>setTimeout(resolve,200));return d.store.getState().zoomLevel;};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, 100);
  console.log('PASS REL-09');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
