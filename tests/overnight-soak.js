const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..');
const output = path.join(root, 'dist', 'overnight');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(output, 'soak-profile-')));
app.commandLine.appendSwitch('js-flags', '--expose-gc');
app.commandLine.appendSwitch('disable-background-networking');

const duration = Number(process.env.DOCLY_SOAK_MINUTES ?? 30) * 60000;
assert.ok(Number.isFinite(duration) && duration > 0 && duration <= 2 * 60 * 60000);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false }
  });
  win.webContents.on('paint', () => {});
  await win.loadFile(path.join(root, 'index.html'));
  const evaluate = (fn, payload) => win.webContents.executeJavaScript(
    '(' + fn.toString() + ')(' + JSON.stringify(payload) + ')'
  );

  await evaluate(async () => {
    const doc = await PDFLib.PDFDocument.create();
    for (let n = 1; n <= 12; n++) {
      doc.addPage().drawText('Docly soak fixture page ' + n, { x: 48, y: 740 });
    }
    window.soakFixture = await doc.save();
  });

  const started = Date.now();
  let cycle = 0;
  let chats = 0;
  let nextReport = 0;
  while (Date.now() - started < duration) {
    cycle++;
    const chat = cycle === 1 || cycle % 10 === 0;
    const state = await evaluate(async ({ chat, cycle }) => {
      const docly = window.docly;
      const doc = await docly.openFileFromBytes('soak.pdf', window.soakFixture);
      await docly.pdfViewer.renderZoomImmediate(125);
      await docly.pdfViewer.renderZoomImmediate(100);
      const block = document.querySelector('#pdf-page-1 .text-edit-block');
      if (!doc || !block) throw new Error('Page text was not rendered');
      const original = block.dataset.currentText;
      const changed = original + ' edited ' + cycle;
      docly.textEngine.commitTextChange(block, changed);
      const edit = block.dataset.currentText === changed;
      const undo = docly.store.undo() && block.dataset.currentText === original;

      let answer = '';
      if (chat) {
        answer = await docly.ai.ask('What appears on this practice page?', original);
      }
      docly.tabManager.closeDocument(doc.id);
      globalThis.gc?.();
      return {
        edit, undo, answers: Number(answer.trim().length > 0),
        tabs: docly.openDocuments.length,
        canvases: document.querySelectorAll('.pdf-page-sheet canvas').length,
        nodes: document.querySelectorAll('*').length,
        heapBytes: globalThis.performance.memory.usedJSHeapSize
      };
    }, { chat, cycle });
    assert.equal(state.edit, true);
    assert.equal(state.undo, true);
    assert.equal(state.tabs, 0);
    if (chat) assert.equal(state.answers, 1);
    chats += state.answers;
    const elapsedMs = Date.now() - started;
    if (elapsedMs >= nextReport || elapsedMs >= duration) {
      const metrics = app.getAppMetrics()
        .filter((item) => ['Tab', 'GPU'].includes(item.type))
        .map((item) => ({ type: item.type, workingSetKiB: item.memory.workingSetSize }));
      console.log(JSON.stringify({ elapsedMs, cycle, chats, ...state, metrics }));
      nextReport = elapsedMs + 60000;
    }
    if (elapsedMs < duration) await pause(Math.min(4500, duration - elapsedMs));
  }

  console.log(JSON.stringify({ completed: true, elapsedMs: Date.now() - started, cycles: cycle, chats }));
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
