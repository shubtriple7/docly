const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'journal-write-failure-'));
app.setPath('userData', profile);
const journal = path.join(profile, 'session_journal.json');
fs.mkdirSync(journal);
fs.writeFileSync(path.join(journal, 'keep.txt'), 'original');
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const warnings = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const messages = [];
      d.toasts.show = (message, kind) => { if (kind === 'warning') messages.push(message); };
      await d.sessionManager.saveSession();
      await d.sessionManager.saveSession();
      return messages;
    })()
  `);
  assert.equal(warnings.length, 1, 'Autosave should report a persistent write failure once');
  assert.match(warnings[0], /recovery.*save.*changes/i);
  assert.equal(fs.readFileSync(path.join(journal, 'keep.txt'), 'utf8'), 'original');
  console.log('PASS: a failed crash-journal write warns without overwriting the previous state.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
