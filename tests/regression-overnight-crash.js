const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const mode = process.env.DOCLY_CRASH_FIXTURE_MODE;
const root = path.join(__dirname, '..', 'dist', 'test-artifacts');

async function parent() {
  fs.mkdirSync(root, { recursive: true });
  const profile = fs.mkdtempSync(path.join(root, 'abrupt-exit-'));
  const run = (stage) => new Promise((resolve, reject) => {
    let killed = false;
    const child = spawn(process.execPath, [path.join(__dirname, 'regression-overnight-crash.js')], {
      windowsHide: true,
      env: { ...process.env, DOCLY_CRASH_FIXTURE_MODE: stage, DOCLY_CRASH_FIXTURE_PROFILE: profile },
      stdio: ['ignore', 'pipe', 'inherit']
    });
    let output = '';
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error(stage + ' timed out: ' + output));
    }, 25000);
    child.stdout.on('data', (chunk) => {
      output += chunk;
      if (stage === 'edit' && !killed && output.includes('JOURNAL_WRITTEN')) {
        killed = child.kill('SIGKILL');
      }
    });
    child.once('error', reject);
    child.once('exit', (code) => {
      clearTimeout(timeout);
      if (stage === 'edit' ? killed : code === 0) resolve();
      else reject(new Error(stage + ' failed: ' + output));
    });
  });
  await run('edit');
  await run('restore');
  console.log('PASS P1-05: an abrupt Electron exit restores the unsaved PDF text edit.');
}

async function child() {
  const { app, BrowserWindow } = require('electron');
  const profile = process.env.DOCLY_CRASH_FIXTURE_PROFILE;
  app.setPath('userData', profile);
  app.commandLine.appendSwitch('disable-background-networking');
  require('../main.js');
  await app.whenReady();
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) {
    await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  }
  const execute = (probe) => win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  if (mode === 'edit') {
    const changed = await execute(async () => {
      const pdf = await PDFLib.PDFDocument.create();
      pdf.addPage().drawText('Original recovery text');
      await window.docly.openFileFromBytes('crash-fixture.pdf', await pdf.save());
      const manager = window.docly.sessionManager;
      manager.setAutosaveInterval(120);
      const deadline = Date.now() + 5000;
      while (!(await window.electronAPI.getSession())?.documents?.length && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      const initial = await window.electronAPI.getSession();
      if (!initial?.documents?.length) throw new Error('Initial autosave did not finish');
      const block = document.querySelector('#pdf-page-1 .text-edit-block');
      window.docly.textEngine.commitTextChange(block, 'Unsaved recovery text');
      return block.dataset.currentText;
    });
    assert.equal(changed, 'Unsaved recovery text');
    for (let n = 0; n < 100; n++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      const journal = path.join(profile, 'session_journal.json');
      if (fs.existsSync(journal) && fs.readFileSync(journal, 'utf8').includes('Unsaved recovery text')) {
        console.log('JOURNAL_WRITTEN');
        return;
      }
    }
    throw new Error('Autosave did not journal the text edit');
  }
  const restored = await execute(async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 25));
    const modal = document.getElementById('session-recovery-modal');
    for (let n = 0; n < 100 && modal.style.display !== 'flex'; n++) await pause();
    if (modal.style.display !== 'flex') throw new Error('Recovery prompt did not appear');
    document.getElementById('session-recover-btn').click();
    for (let n = 0; n < 100; n++) {
      const block = document.querySelector('#pdf-page-1 .text-edit-block');
      if (block?.dataset.currentText === 'Unsaved recovery text') {
        return { title: window.docly.getActiveDocument()?.title, text: block.dataset.currentText };
      }
      await pause();
    }
    return null;
  });
  assert.deepEqual(restored, { title: 'crash-fixture.pdf', text: 'Unsaved recovery text' });
  app.exit(0);
}

(mode ? child() : parent().then(() => require('electron').app.exit(0))).catch((error) => {
  console.error(error);
  require('electron').app.exit(1);
});
