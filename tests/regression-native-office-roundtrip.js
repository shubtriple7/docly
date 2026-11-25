const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');
const makeOfficeFixture = require('./office-fixture');

const format = process.env.DOCLY_OFFICE_FIXTURE || 'docx';
const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, format + '-roundtrip-'));
app.setPath('userData', profile);
const input = path.join(profile, 'source.' + format);
const output = path.join(profile, 'copy.' + format);
const bytes = makeOfficeFixture(format);
fs.writeFileSync(input, bytes);
let selected = input;
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const run = (script) => win.webContents.executeJavaScript(script);
  const open = async () => run(`(async () => {
    const d = window.docly;
    await d.openFileDialogPrompt();
    return d.getActiveDocument()?.type ?? null;
  })()`);
  assert.equal(await open(), format, 'Native picker must open the Office package');
  assert.match(await run("document.getElementById('office-preview')?.textContent || ''"), /read.only/i);
  if (format !== 'pptx') {
    assert.match(await run("document.getElementById('office-preview').textContent"), /Round trip content/);
  }
  await run("window.docly.commands.get('file.save').run()");
  assert.deepEqual(fs.readFileSync(output), bytes);
  await run("window.docly.tabManager.closeDocument(window.docly.getActiveDocument().id)");
  selected = output;
  assert.equal(await open(), format);
  console.log('PASS native ' + format.toUpperCase() + ' opens, saves unchanged bytes, and reopens.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
