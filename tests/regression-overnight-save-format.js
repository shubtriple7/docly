const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'native-format-'));
app.setPath('userData', profile);
const destination = path.join(profile, 'mislabelled.docx');
let formats;
dialog.showSaveDialog = async (_win, options) => {
  formats = options.filters.flatMap((filter) => filter.extensions);
  return { canceled: false, filePath: destination };
};
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const messages = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const pdf = await PDFLib.PDFDocument.create();
      pdf.addPage().drawText('PDF source');
      await d.openFileFromBytes('fixture.pdf', await pdf.save());
      const messages = [];
      d.toasts.show = (text, kind) => messages.push({ text, kind });
      await d.commands.get('file.save').run();
      return messages;
    })()
  `);
  assert.deepEqual({ formats, wrote: fs.existsSync(destination) }, { formats: ['pdf'], wrote: false });
  assert.ok(messages.some(({ text, kind }) => kind === 'error' && text.includes('.pdf')));
  console.log('PASS P1-11: native PDF Save lists PDF only and rejects an unsupported extension.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
