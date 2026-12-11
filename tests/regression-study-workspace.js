const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');
const { PDFDocument } = require('pdf-lib');

const root = process.env.DOCLY_TEST_ARTIFACTS || path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const fixture = fs.mkdtempSync(path.join(root, 'study-workspace-'));
const indexed = path.join(fixture, 'Indexed.pdf');
const output = path.join(fixture, 'Organizer.pdf');
dialog.showOpenDialog = async (_win, options) => ({
  canceled: false, filePaths: [options.properties.includes('openDirectory') ? fixture : indexed]
});
dialog.showSaveDialog = async () => ({ canceled: false, filePath: output });
require('../main.js');

async function writeFixture(text) {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText(text, { x: 40, y: 650, size: 18 });
  pdf.addPage().drawText('Second reference page', { x: 40, y: 650, size: 18 });
  pdf.addPage().drawText('Third reference page', { x: 40, y: 650, size: 18 });
  fs.writeFileSync(indexed, await pdf.save());
}

app.whenReady().then(async () => {
  await writeFixture('ORCHARD ARCHIVE');
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  const run = script => win.webContents.executeJavaScript(script);
  const capture = async (filename) => {
    await run('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    fs.writeFileSync(path.join(fixture, filename), (await win.capturePage()).toPNG());
  };
  const study = await run(`(async () => {
    const d = window.docly;
    const source = await electronAPI.openFileDialog();
    const doc = await d.openFileFromBytes(source.fileName, source.bytes, null, source.filePath);
    if (!d.readingLibrary) return null;
    d.thumbnails.setActivePage(2);
    d.documentTools.open('bookmarks');
    const modal = document.querySelector('.document-tools-dialog');
    modal.querySelector('input').value = 'Key argument';
    modal.querySelector('form').requestSubmit();
    for (let i = 0; i < 100 && !modal.textContent.includes('Bookmark added'); i++) await new Promise(r => setTimeout(r, 10));
    const saved = await electronAPI.getStudyData();
    modal.close();
    const originalScroll = d.pdfViewer.scrollToPage;
    let resumed;
    d.pdfViewer.scrollToPage = function (page) { resumed = page; return originalScroll.call(this, page); };
    d.tabManager.closeDocument(doc.id);
    const reopened = await d.openFileFromBytes(source.fileName, source.bytes, null, source.filePath);
    d.pdfViewer.scrollToPage = originalScroll;
    d.study.addHighlight({ pageNum: 2, text: 'Harvest protocol', note: 'Keep the wooden crates', tag: 'concept', docId: reopened.fingerprint });
    d.documentTools.createStudySet();
    const card = d.quizEngine.getAllCards().find(item => item.source?.fingerprint === reopened.fingerprint);
    d.quizEngine.reviewCard(card.id, 2);
    d.documentTools.open();
    const dashboard = document.querySelector('dialog.document-tools-dialog[open]');
    const labels = [...dashboard.querySelectorAll('.document-tools-rows button')].map(button => [button.textContent, button.disabled]);
    [...dashboard.querySelectorAll('nav button')].find(button => button.textContent === 'Notes library').click();
    const query = dashboard.querySelector('input[type=search]');
    query.value = 'wooden crates';
    query.dispatchEvent(new Event('input'));
    const notes = dashboard.querySelector('section ul').textContent;
    [...dashboard.querySelectorAll('nav button')].find(button => button.textContent === 'Study sets').click();
    let exportFile;
    d.downloadBlob = (data, name) => { exportFile = { data, name }; };
    [...dashboard.querySelectorAll('button')].find(button => button.textContent === 'Export for Anki').click();
    const exported = [exportFile.name, await exportFile.data.text()];
    [...dashboard.querySelectorAll('nav button')].find(button => button.textContent === 'Study dashboard').click();
    return { bookmarks: saved.readingLibrary[doc.fingerprint].bookmarks, resumed, labels, notes, exported };
  })()`);
  assert.equal(study?.bookmarks[0].label, 'Key argument');
  assert.equal(study.bookmarks[0].pageNum, 2);
  assert.equal(study.resumed, 2);
  assert.deepEqual(study.labels, [['Start review', true], ['Review missed', false], ['Resume set', false]]);
  assert.match(study.notes, /Indexed\.pdf.*Page 2.*wooden crates/);
  assert.match(study.exported[0], /Anki\.tsv$/);
  assert.match(study.exported[1], /#tags column:3[\s\S]*Source: Indexed\.pdf, page 2[\s\S]*"Docly Concept"/i);
  fs.writeFileSync(path.join(fixture, study.exported[0]), study.exported[1], 'utf8');
  await capture('study-dashboard.png');
  win.setSize(960, 640);

  const organizer = await run(`(async () => {
    const d = window.docly;
    const modal = document.querySelector('dialog.document-tools-dialog[open]');
    [...modal.querySelectorAll('nav button')].find(button => button.textContent === 'Page organizer').click();
    modal.querySelector('[aria-label="Move left page 2"]').click();
    const order = [...modal.querySelectorAll('.document-tools-page-preview')].map(item => Number(item.dataset.page));
    modal.querySelector('.document-tools-pages input[type=checkbox]').click();
    const click = (label) => [...modal.querySelectorAll('button')].find(button => button.textContent === label).click();
    click('Extract selected');
    const status = modal.querySelector('[role=status]');
    for (let i = 0; i < 180 && !status.textContent.includes('copy saved'); i++) await new Promise(r => setTimeout(r, 20));
    const saved = status.textContent;
    const split = modal.querySelector('section > label input');
    split.value = '1, 2-3';
    click('Split ranges');
    for (let i = 0; i < 180 && !status.textContent.includes('copies saved'); i++) await new Promise(r => setTimeout(r, 20));
    return { order, saved, split: status.textContent, original: d.pdfViewer.pdfDoc.numPages };
  })()`);
  assert.deepEqual(organizer, { order: [2, 1, 3], saved: '1 PDF copy saved.', split: '2 PDF copies saved.', original: 3 });
  assert.equal((await PDFDocument.load(fs.readFileSync(output))).getPageCount(), 1);
  assert.equal((await PDFDocument.load(fs.readFileSync(path.join(fixture, 'Indexed-split-2.pdf')))).getPageCount(), 2);
  await capture('page-organizer.png');
  fs.rmSync(output);
  for (const filename of ['Indexed-split-1.pdf', 'Indexed-split-2.pdf']) fs.rmSync(path.join(fixture, filename));

  const scan = await run(`(async () => {
    const pdf = await PDFLib.PDFDocument.create();
    const canvas = document.createElement('canvas');
    canvas.width = 940;
    canvas.height = 220;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'black';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText('CACHED GARDEN', 50, 125);
    pdf.addPage().drawImage(await pdf.embedPng(canvas.toDataURL()), { x: 35, y: 480, width: 520, height: 120 });
    return Array.from(await pdf.save());
  })()`);
  fs.writeFileSync(path.join(fixture, 'Scanned.pdf'), Buffer.from(scan));
  const library = await run(`(async () => {
    const api = await import('./src/study/offline-library.js');
    const { startOfflineOcr } = await import('./src/viewer/document-pdf-tools.js');
    const root = await electronAPI.addLibraryFolder();
    let worker;
    let recognitions = 0;
    const getWorker = async () => {
      const engine = await (worker ??= startOfflineOcr());
      return { recognize: (...args) => { recognitions++; return engine.recognize(...args); } };
    };
    try {
      const first = await api.refreshFolder(root, { getWorker });
      const second = await api.refreshFolder(root, { getWorker });
      const hits = await api.searchLibrary([root], 'orchard archive');
      const scans = await api.searchLibrary([root], 'cached garden');
      return [first.updated, second.reused, recognitions, hits.map(({ relative, pageNum }) => [relative, pageNum]), scans[0]?.relative];
    } finally { if (worker) await (await worker).terminate(); }
  })()`);
  assert.deepEqual(library, [2, 2, 1, [['Indexed.pdf', 1]], 'Scanned.pdf']);
  const reloaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  win.reload();
  await reloaded;
  await writeFixture('REVISED LIBRARY CONTENT');
  const revised = await run(`(async () => {
    const api = await import('./src/study/offline-library.js');
    const roots = await electronAPI.getLibraryFolders();
    const before = await api.searchLibrary(roots, 'orchard archive');
    const refresh = await api.refreshFolder(roots[0]);
    const after = await api.searchLibrary(roots, 'revised library content');
    return [before.length, refresh.updated, refresh.reused, after.length,
      (await api.searchLibrary(roots, 'orchard archive')).length, (await api.searchLibrary(roots, 'cached garden')).length];
  })()`);
  assert.deepEqual(revised, [1, 1, 1, 1, 0, 1]);
  console.log('PASS: dashboard, bookmarks and resume, notes, Anki export, page organizer and persistent offline library.');
  console.log('Visual evidence: ' + fixture);
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
