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
      pdf.addPage().drawText('Ink recovery fixture', { x: 30, y: 700 });
      const doc = await d.openFileFromBytes('ink.pdf', await pdf.save());
      d.annotations.setTool('ink');
      const page = document.getElementById('pdf-page-1');
      const r = page.getBoundingClientRect();
      const pointer = (type, x, y) => new PointerEvent(type, {
        bubbles: true, button: 0, clientX: r.left + x, clientY: r.top + y
      });
      page.dispatchEvent(pointer('pointerdown', 30, 30));
      window.dispatchEvent(pointer('pointermove', 90, 70));
      window.dispatchEvent(pointer('pointerup', 90, 70));
      const recorded = doc.inkStrokes?.length;
      const snapshot = JSON.parse(JSON.stringify(d.sessionManager.getSessionSnapshot()));
      d.tabManager.closeDocument(doc.id);
      await d.sessionManager.restoreSession(snapshot);
      return {
        recorded,
        recovered: d.getActiveDocument()?.inkStrokes?.length ?? 0,
        painted: document.querySelectorAll('#pdf-page-1 .annot-ink-stroke path').length,
        modified: Boolean(d.getActiveDocument()?.isModified)
      };
    })()
  `);
  assert.deepEqual(result, { recorded: 1, recovered: 1, painted: 1, modified: true });
  console.log('PASS: a drawn PDF ink stroke survives the recovery snapshot and renders.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
