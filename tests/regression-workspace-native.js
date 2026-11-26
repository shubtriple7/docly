const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, dialog, Menu } = require('electron');
const { PDFDocument } = require('pdf-lib');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, 'workspace-native-'));
const input = path.join(profile, 'Review.pdf');
const output = path.join(profile, 'Review copy.pdf');
app.setPath('userData', profile);
let openTarget = input;
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [openTarget] });
let saveTarget = output;
dialog.showSaveDialog = async () => ({ canceled: false, filePath: saveTarget });
require('../main.js');

app.whenReady().then(async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Workspace fixture');
  pdf.addPage().drawText('Second page');
  const original = Buffer.from(await pdf.save());
  fs.writeFileSync(input, original);
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  const run = (script) => win.webContents.executeJavaScript(script);
  const waitFor = (condition) => run(`(async () => {
    for (let i = 0; i < 160; i++) {
      if (${condition}) return true;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return false;
  })()`);
  assert.equal(await run('!!document.querySelector(".workspace-library")'), true, 'The workspace must present a file library');
  assert.equal(await run(`(() => {
    const logo = document.querySelector('#btn-back-to-hub img');
    return logo?.getAttribute('src') === './assets/docly_icon.png' && logo.naturalWidth === 256;
  })()`), true, 'The title bar uses the updated branded app icon');
  await run('document.getElementById("hub-open-file-btn").click()');
  assert.equal(await waitFor('window.docly.getActiveDocument()?.title === "Review.pdf" && document.querySelector("#pdf-page-1 canvas")'), true);
  assert.equal(await run('document.getElementById("workspace-document-title").textContent'), 'Review.pdf');
  assert.equal(await run('document.getElementById("workspace-page-count").textContent'), '1 / 2');
  await run('document.getElementById("workspace-page-next").click()');
  assert.equal(await waitFor('document.getElementById("workspace-page-count").textContent === "2 / 2"'), true);
  assert.equal(await run(`(() => {
    document.getElementById('workspace-star-btn').click();
    window.docly.showHub();
    document.querySelector('[data-workspace-view="starred"]').click();
    const exists = document.querySelector('#hub-recent-tbody .workspace-file')?.title === 'Review.pdf';
    document.querySelector('#hub-view [data-workspace-filter="office"]').click();
    const filtered = !document.querySelector('#hub-recent-tbody .workspace-file');
    window.docly.showEditor();
    return exists && filtered;
  })()`), true);
  await run('document.getElementById("workspace-save-btn").click()');
  for (let n = 0; n < 160 && !fs.existsSync(output); n++) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.deepEqual(fs.readFileSync(output), original);
  const restored = await run(`(async () => {
    const d = window.docly;
    const doc = d.getActiveDocument();
    const snapshot = await electronAPI.saveSession(d.sessionManager.getSessionSnapshot());
    const stored = await electronAPI.getSession();
    d.tabManager.closeDocument(doc.id);
    d.sessionManager.showRecoveryPrompt(stored);
    document.getElementById('session-recover-btn').click();
    for (let i = 0; i < 160; i++) {
      if (d.getActiveDocument()?.filePath === doc.filePath && document.querySelector('#pdf-page-1 canvas')) {
        return snapshot.success && document.getElementById('workspace-document-title').textContent;
      }
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    return false;
  })()`);
  assert.equal(restored, 'Review.pdf');
  console.log('PASS: workspace controls open and save native bytes, and the recovery prompt restores the canvas.');
  const history = await run(`(async () => {
    const d = window.docly;
    const body = document.getElementById('active-document-body');
    d.tabManager.createDocument('docx', 'History fixture.docx');
    for (const text of ['first checkpoint', 'second checkpoint']) {
      body.textContent = text;
      body.dispatchEvent(new Event('input'));
      await d.sessionManager.saveSession();
    }
    const entries = await window.electronAPI.listRecoveryHistory?.() || [];
    const entry = entries.find(item => item.title === 'History fixture.docx');
    if (!entry) return [];
    const older = entries.find(item => item.title === entry.title && item.id !== entry.id);
    const copy = await window.electronAPI.getRecoveryVersion(older.id);
    const original = d.getActiveDocument();
    await d.sessionManager.openHistoryCopy(copy);
    return [original.content, d.getActiveDocument().content, d.getActiveDocument().filePath];
  })()`);
  assert.deepEqual(history, ['second checkpoint', 'first checkpoint', null], 'Recovery history opens an older independent copy');
  await run('window.docly.tabManager.switchDocument(window.docly.openDocuments.find(d => d.title === "Review.pdf").id)');
  let printRequest;
  win.webContents.print = (options, callback) => {
    printRequest = (async () => {
      const pages = await run("document.querySelectorAll('#print-document canvas').length");
      const printed = await PDFDocument.load(await win.webContents.printToPDF({ printBackground: true }));
      callback(true);
      return [options.silent, pages, printed.getPageCount()];
    })();
  };
  await run(`document.getElementById('tab-btn-file').click();
    document.getElementById('btn-file-tab-print').click();`);
  for (let n = 0; n < 80 && !printRequest; n++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.deepEqual(await printRequest, [false, 2, 2], 'Print opens a native dialog with both PDF pages staged and printable');
  saveTarget = path.join(profile, 'Keyboard Save As.pdf');
  const saveAsHandled = await run(`window.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'S', ctrlKey: true, shiftKey: true, cancelable: true
  }))`);
  for (let n = 0; n < 60 && !fs.existsSync(saveTarget); n++) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(saveAsHandled, false, 'Ctrl+Shift+S is handled');
  assert.deepEqual(fs.readFileSync(saveTarget), original, 'Save As writes a native copy');
  const zoom = await run(`(() => {
    const slider = document.getElementById('zoom-range-slider');
    slider.value = '125';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
    const afterSlider = window.docly.store.getState().zoomLevel;
    document.getElementById('status-zoom-in').click();
    return [afterSlider, slider.value, document.getElementById('status-zoom-val').textContent];
  })()`);
  assert.deepEqual(zoom, [125, '135', '135%'], 'Footer zoom updates the document and reflects button changes');
  const warnings = await run(`(() => {
    const d = window.docly;
    const show = d.toasts.show;
    let warnings = 0;
    d.toasts.show = (message) => {
      if (message.startsWith('Click any PDF text line')) warnings++;
    };
    try {
      const picker = document.getElementById('highlight-color-picker');
      picker.value = '#123456';
      for (let i = 0; i < 10; i++) picker.dispatchEvent(new Event('input'));
      const previewWarnings = warnings;
      picker.dispatchEvent(new Event('change'));
      return [previewWarnings, warnings];
    } finally {
      d.toasts.show = show;
    }
  })()`);
  assert.deepEqual(warnings, [0, 1], 'Color preview stays quiet and the committed color shows one warning');
  const offlineQuiz = await run(`(async () => {
    const d = window.docly;
    d.quizEngine.callOllamaApi = async () => { throw new Error('Offline test'); };
    const contents = [];
    for (const text of ['Orchards contain ripe apples and flowering trees.', 'Containers bundle services and dependencies.']) {
      const source = await PDFLib.PDFDocument.create();
      source.addPage().drawText(text);
      await d.openFileFromBytes(text.split(' ')[0] + '.pdf', await source.save());
      await d.commands.get('study.quiz-me').run();
      const modal = document.getElementById('docly-interactive-quiz-modal');
      contents.push(modal.textContent);
      modal.remove();
    }
    return contents;
  })()`);
  assert.match(offlineQuiz[0], /apples/i);
  assert.match(offlineQuiz[1], /dependencies/i);
  assert.doesNotMatch(offlineQuiz[1], /apples|Transport Layer/i);
  const quiz = await run(`(async () => {
    const d = window.docly;
    await d.commands.get('file.new-pdf').run();
    d.quizEngine.callOllamaApi = async () => { throw new Error('Offline test'); };
    await d.commands.get('ai.quiz').run();
    await d.commands.get('study.quiz-me').run();
    return document.getElementById('docly-interactive-quiz-modal')?.textContent.slice(0, 250) || '';
  })()`);
  assert.equal(quiz, '', 'A blank PDF has no material for a revision quiz');
  const blankTabs = await run(`(() => {
    const d = window.docly;
    const body = document.getElementById('active-document-body');
    const plus = document.getElementById('btn-new-tab');
    const read = () => [body.textContent.trim(), !!document.getElementById('ocr-prompt-banner')];
    plus.click();
    const first = d.getActiveDocument();
    const firstBlank = read();
    body.textContent = 'First tab only';
    body.dispatchEvent(new Event('input', { bubbles: true }));
    plus.click();
    const secondBlank = read();
    d.tabManager.switchDocument(first.id);
    return [firstBlank, secondBlank, body.textContent.trim()];
  })()`);
  assert.deepEqual(blankTabs, [['', false], ['', false], 'First tab only'], 'New tabs start blank and retain their own content');
  const fileMenu = Menu.getApplicationMenu().items.find((item) => item.label === 'File').submenu;
  const formats = [
    ['New Document (DOCX)', 'docx', '!document.getElementById("active-document-body").textContent.trim()'],
    ['New Spreadsheet (XLSX)', 'xlsx', '!document.getElementById("spreadsheet-container").classList.contains("hidden")'],
    ['New PDF Editor', 'pdf', 'document.querySelector("#pdf-page-1 canvas") && !document.getElementById("ocr-prompt-banner")']
  ];
  const failedFormats = [];
  for (const [label, type, ready] of formats) {
    const priorId = await run('window.docly.getActiveDocument().id');
    fileMenu.items.find((item) => item.label === label).click();
    if (!await waitFor(`window.docly.getActiveDocument()?.id !== ${priorId} &&
      window.docly.getActiveDocument()?.type === '${type}' && ${ready}`)) failedFormats.push(label);
  }
  assert.deepEqual(failedFormats, [], 'Native File menu must open each editor');
  const sheetRecovered = await run(`(async () => {
    const d = window.docly;
    d.commands.execute('file.new-sheet');
    const sheet = d.getActiveDocument();
    d.sheetGrid.setCellValue('A1', '27');
    d.sheetGrid.setCellValue('B1', '=A1+3');
    d.commands.execute('file.new-sheet');
    const otherSheetIsEmpty = d.sheetGrid.data.A1 === undefined;
    d.tabManager.switchDocument(sheet.id);
    const saved = await electronAPI.saveSession(d.sessionManager.getSessionSnapshot());
    const session = await electronAPI.getSession();
    const source = session.documents.find((item) => item.id === sheet.id);
    d.tabManager.closeDocument(sheet.id);
    await d.sessionManager.restoreSession({ documents: [source], activeDocId: source.id });
    return [saved.success, otherSheetIsEmpty, d.sheetGrid.data.A1?.raw, d.sheetGrid.data.B1?.raw, d.sheetGrid.data.B1?.value];
  })()`);
  assert.deepEqual(sheetRecovered, [true, true, '27', '=A1+3', 30], 'Spreadsheet edits belong to their tab and recover from disk');
  const blockedSaves = [];
  for (const [label, format] of formats.slice(0, 2)) {
    const marker = 'Native ' + format + ' content';
    saveTarget = path.join(profile, 'Created.' + format);
    fileMenu.items.find((item) => item.label === label).click();
    assert.equal(await waitFor(`window.docly.getActiveDocument()?.type === '${format}' && !window.docly.getActiveDocument()?.officeBytes`), true);
    await run(`(() => {
      if ('${format}' === 'docx') {
        const body = document.getElementById('active-document-body');
        body.textContent = '${marker}';
        body.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        const cell = document.querySelector('.sheet-cell[data-coord="A1"]');
        cell.focus();
        cell.textContent = '${marker}';
        cell.dispatchEvent(new Event('input', { bubbles: true }));
      }
    })()`);
    fileMenu.items.find((item) => item.label === 'Save / Export Document').click();
    for (let n = 0; n < 50 && !fs.existsSync(saveTarget); n++) await new Promise((resolve) => setTimeout(resolve, 25));
    if (!fs.existsSync(saveTarget)) {
      blockedSaves.push(format);
      continue;
    }
    openTarget = saveTarget;
    fileMenu.items.find((item) => item.label === 'Open Document...').click();
    assert.equal(await waitFor(`window.docly.getActiveDocument()?.title === 'Created.${format}'`), true);
    assert.equal(await run(`(() => {
      const d = window.docly;
      if (d.getActiveDocument().officeBytes) return false;
      return '${format}' === 'docx'
        ? document.getElementById('active-document-body').textContent.includes('${marker}')
        : d.sheetGrid.data.A1?.raw === '${marker}';
    })()`), true, 'Reopened ' + format + ' remains editable');
  }
  assert.deepEqual(blockedSaves, [], 'New Office files save from the native File menu');
  const ollama = http.createServer((request, response) => {
    if (request.headers.origin !== 'http://127.0.0.1') {
      response.writeHead(403).end();
      return;
    }
    response.setHeader('Access-Control-Allow-Origin', request.headers.origin);
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    response.setHeader('Access-Control-Allow-Headers', 'content-type');
    response.setHeader('Content-Type', 'application/json');
    if (request.method === 'OPTIONS') response.writeHead(204).end();
    else if (request.url === '/api/tags') response.end(JSON.stringify({ models: [{ name: 'test-model' }] }));
    else if (request.url === '/api/chat') response.end(JSON.stringify({ message: { content: 'Unrelated sample answer.' } }));
    else if (request.url === '/api/generate') {
      let body = '';
      request.on('data', (chunk) => { body += chunk; });
      request.on('end', () => {
        if (JSON.parse(body).options?.num_gpu === 0) response.end(JSON.stringify({ response: 'Local generation works' }));
      });
    } else response.writeHead(404).end();
  });
  await new Promise((resolve) => ollama.listen(0, '127.0.0.1', resolve));
  try {
    const result = await run(`(async () => {
      const ai = window.docly.ai;
      ai.ollama.setBaseUrl('http://127.0.0.1:${ollama.address().port}');
      const status = await ai.checkOllamaStatus();
      ai.ollama.timeoutMs = 150;
      const generated = status.online && await ai.ollama.generate({ model: ai.activeModel, prompt: 'Test' });
      return [status.state, generated];
    })()`);
    assert.deepEqual(result, ['connected', 'Local generation works'], 'Desktop Ollama retries on CPU after generation stalls');
    const answer = await run(`window.docly.ai.askOllama('How is the harvest protected?',
      '[p. 7]: The orchard protects its apples using wooden crates.', null,
      [{ pageNum: 7, text: 'The orchard protects its apples using wooden crates.' }])`);
    assert.match(answer, /\[p\. 7\].*wooden crates/s, 'An uncited model reply falls back to the matching document excerpt');
  } finally {
    ollama.close();
  }
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
