const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'form-recovery-')));
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const pdf = await PDFLib.PDFDocument.create();
      const page = pdf.addPage();
      pdf.getForm().createTextField('Review').addToPage(page, { x: 60, y: 650, height: 20 });
      const doc = await d.openFileFromBytes('form-recovery.pdf', await pdf.save());
      const field = () => document.querySelector('.docly-form-widget[data-field-name="Review"] input');
      const pause = () => new Promise((resolve) => setTimeout(resolve, 50));
      const read = () => window.electronAPI.getSession();
      for (let n = 0; n < 50 && !(await read())?.documents?.length; n++) await pause();
      if (!(await read())?.documents?.length) throw new Error('Initial journal did not save');
      field().value = 'Unsaved form response';
      field().dispatchEvent(new Event('input', { bubbles: true }));
      let snapshot = await read();
      for (let n = 0; n < 40 && !snapshot?.documents[0]?.formData?.Review; n++) {
        await pause();
        snapshot = await read();
      }
      await d.sessionManager.clearSession();
      d.tabManager.closeDocument(doc.id);
      await d.sessionManager.restoreSession(snapshot);
      return { value: field()?.value ?? null, modified: !!d.getActiveDocument()?.isModified };
    })()
  `);
  assert.deepEqual(result, { value: 'Unsaved form response', modified: true });
  console.log('PASS P1-10: unsaved AcroForm values autosave and restore into the interactive field.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
