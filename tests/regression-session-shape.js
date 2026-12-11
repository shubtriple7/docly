const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const pdf = await PDFLib.PDFDocument.create();
      pdf.addPage().drawText('Shape recovery fixture', { x: 30, y: 700 });
      const doc = await d.openFileFromBytes('shapes.pdf', await pdf.save());
      const types = ['rectangle', 'ellipse', 'line', 'arrow'];
      types.forEach((type) => d.annotations.addShape(type));
      const snapshot = JSON.parse(JSON.stringify(d.sessionManager.getSessionSnapshot()));
      d.tabManager.closeDocument(doc.id);
      await d.sessionManager.restoreSession(snapshot);
      const shapes = [...document.querySelectorAll('#pdf-page-1 .annot-shape')];
      return {
        types: d.getActiveDocument()?.pdfAnnotations?.map((shape) => shape.shapeType) ?? [],
        onPage: shapes.map((shape) => [shape.style.left, shape.style.top, shape.style.height]),
        hasArrow: Boolean(shapes.at(-1)?.querySelector('svg marker'))
      };
    })()
  `);
  assert.deepEqual(result, {
    types: ['rectangle', 'ellipse', 'line', 'arrow'],
    onPage: ['100px', '100px', '3px', '100px'].map((height) => ['140px', '160px', height]),
    hasArrow: true
  });
  console.log('PASS: PDF rectangle, ellipse, line and arrow recover at their original geometry.');
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
