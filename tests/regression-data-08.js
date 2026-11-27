const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const p=await PDFLib.PDFDocument.create();p.addPage();const document=d.createNewDocument('pdf','Encrypted.pdf');document.pdfBytes=await p.save();document.sourceEncrypted=true;const notices=[];d.toasts.show=(text,kind)=>notices.push([text,kind]);await d.commands.get('file.export-pdf').run();return notices.some(([text,kind])=>kind==='error'&&text.includes('Encrypted PDFs'));};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, true);
  console.log('PASS DATA-08');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
