const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'pdf-roundtrip-'));
app.setPath('userData', profile);
const output = path.join(profile, 'roundtrip.pdf');
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const original = await win.webContents.executeJavaScript(`
    (async () => {
      const fixture = await PDFLib.PDFDocument.create();
      fixture.setTitle('Round-trip fixture');
      fixture.addPage().drawText('Round-trip content');
      const bytes = await fixture.save();
      await docly.openFileFromBytes('roundtrip.pdf', bytes);
      await docly.commands.execute('file.save');
      return Array.from(bytes);
    })()
  `);
  for (let attempt = 0; attempt < 100 && !fs.existsSync(output); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  const saved = fs.readFileSync(output);
  assert.equal(saved.equals(Buffer.from(original)), true,
    'A no-edit save must preserve the original bytes');
  console.log('PASS P1-04: opening and saving an unedited PDF preserves exact bytes.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});

