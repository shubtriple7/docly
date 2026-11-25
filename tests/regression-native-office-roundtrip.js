const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');
const makeOfficeFixture = require('./office-fixture');

const formats = process.env.DOCLY_OFFICE_FIXTURE ? [process.env.DOCLY_OFFICE_FIXTURE] : ['docx', 'xlsx', 'pptx'];
const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'office-roundtrip-'));
app.setPath('userData', profile);
const external = process.env.DOCLY_EXTERNAL_OFFICE_DIR;
let selected;
let output;
let saveFormats;
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
dialog.showSaveDialog = async (_win, options) => {
  saveFormats = options.filters.flatMap((filter) => filter.extensions);
  return { canceled: false, filePath: output };
};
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
  for (const format of formats) {
    selected = path.join(external || profile, 'source.' + format);
    output = path.join(external || profile, 'copy.' + format);
    const bytes = external ? fs.readFileSync(selected) : makeOfficeFixture(format);
    if (!external) fs.writeFileSync(selected, bytes);
    assert.equal(await open(), format, 'Native picker must open the Office package');
    const preview = await run("document.getElementById('office-preview')?.textContent || ''");
    assert.match(preview, /read.only/i);
    const exportCard = await run(`(() => {
      const el = document.getElementById('export-as-txt');
      return { disabled: el.hasAttribute('disabled'), reason: el.title };
    })()`);
    assert.equal(exportCard.disabled, true, 'Preview must disable exports that cannot read the package');
    assert.match(exportCard.reason, /read.only/i);

    assert.match(preview, format === 'pptx' ? /1 slide/ : external ? /External Office/ : /Round trip content/);
    await run("window.docly.commands.get('file.save').run()");
    assert.deepEqual(saveFormats, [format]);
    assert.deepEqual(fs.readFileSync(output), bytes);
    await run("window.docly.tabManager.closeDocument(window.docly.getActiveDocument().id)");
    selected = output;
    assert.equal(await open(), format);
    const restored = await run(`(async () => {
      const d = window.docly;
      const snapshot = d.sessionManager.getSessionSnapshot();
      d.tabManager.closeDocument(d.getActiveDocument().id);
      await d.sessionManager.restoreSession(snapshot);
      return {
        type: d.getActiveDocument()?.type,
        preview: Boolean(d.getActiveDocument()?.officeBytes)
      };
    })()`);
    assert.deepEqual(restored, { type: format, preview: true }, 'Recovery must reopen the native package');
    await run("window.docly.tabManager.closeDocument(window.docly.getActiveDocument().id)");
    console.log('PASS native ' + format.toUpperCase() + ' opens, saves unchanged bytes, and reopens.');
  }
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
