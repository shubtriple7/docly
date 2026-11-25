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
      pdf.addPage().drawText('Note recovery fixture', { x: 30, y: 700 });
      const doc = await d.openFileFromBytes('note.pdf', await pdf.save());
      d.annotations.addStickyNote('Original note');
      const selector = '#pdf-page-1 .annot-sticky-note [contenteditable]';
      const edit = document.querySelector(selector);
      edit.textContent = 'Updated note';
      edit.dispatchEvent(new Event('input', { bubbles: true }));
      const recorded = doc.pdfAnnotations[0].text;
      const snapshot = JSON.parse(JSON.stringify(d.sessionManager.getSessionSnapshot()));
      d.tabManager.closeDocument(doc.id);
      await d.sessionManager.restoreSession(snapshot);
      return {
        recorded,
        restored: document.querySelector(selector)?.textContent ?? null,
        modified: Boolean(d.getActiveDocument()?.isModified)
      };
    })()
  `);
  assert.deepEqual(result, { recorded: 'Updated note', restored: 'Updated note', modified: true });
  console.log('PASS: an edited PDF sticky note retains its text and appears after recovery.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
