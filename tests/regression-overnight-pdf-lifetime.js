const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-task-test-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const fixture = async (text) => {
        const pdf = await PDFLib.PDFDocument.create();
        pdf.addPage().drawText(text);
        return pdf.save();
      };
      const alpha = await d.openFileFromBytes('alpha.pdf', await fixture('Alpha fixture'));
      const alphaProxy = d.pdfViewer.pdfDoc;
      const beta = await d.openFileFromBytes('beta.pdf', await fixture('Beta fixture'));
      const betaProxy = d.pdfViewer.pdfDoc;
      d.tabManager.closeDocument(beta.id);
      for (let n = 0; n < 100 && d.pdfViewer.pdfDoc !== alphaProxy; n++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      const restored = d.pdfViewer.pdfDoc === alphaProxy;
      d.tabManager.closeDocument(alpha.id);
      return {
        restored, alphaClosed: alphaProxy.loadingTask.destroyed, betaClosed: betaProxy.loadingTask.destroyed,
        canvases: document.querySelectorAll('.pdf-page-sheet canvas').length
      };
    })()
  `);
  assert.deepEqual(result, { restored: true, alphaClosed: true, betaClosed: true, canvases: 0 });
  console.log('PASS P1-01: closing PDF tabs releases their loading tasks and restores the remaining document.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
