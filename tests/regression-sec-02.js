const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-sec-02-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const doc = await PDFLib.PDFDocument.create();
      doc.addPage().drawText('PDF.js upgrade fixture');
      await window.docly.openFileFromBytes('fixture.pdf', await doc.save());
      const page = await window.docly.pdfViewer.pdfDoc.getPage(1);
      const text = (await page.getTextContent()).items.map((item) => item.str).join(' ');
      return {
        version: window.pdfjsLib.version,
        text,
        rendered: Boolean(document.querySelector('#pdf-page-1 canvas'))
      };
    })()
  `);
  assert.deepEqual(result, { version: '6.5.438', text: 'PDF.js upgrade fixture', rendered: true });
  console.log('PASS SEC-02: PDF.js 6.5.438 opens, renders and extracts a normal PDF.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
