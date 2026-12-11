const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');

const root = process.env.DOCLY_TEST_ARTIFACTS || path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const destination = fs.mkdtempSync(path.join(root, 'document-tools-'));
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [destination] });
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  const run = (script) => win.webContents.executeJavaScript(script);
  const results = await run(`(async () => {
    const { compareWords, searchPdfFiles, startOfflineOcr, transformPdfs, openPdf, pdfText } =
      await import('./src/viewer/document-pdf-tools.js');
    const { PDFDocument } = window.PDFLib;
    const make = async (name, lines) => {
      const pdf = await PDFDocument.create();
      for (const line of lines) pdf.addPage().drawText(line, { x: 35, y: 660, size: 18 });
      return new File([await pdf.save()], name);
    };
    const before = await make('Earlier.pdf', ['Blue orchards.', 'Text on the second page.']);
    const after = await make('Later.pdf', ['Green orchards.']);
    const diff = compareWords('Blue orchards.', 'Green orchards.');

    document.getElementById('hub-document-tools-btn').click();
    const panel = document.querySelector('.document-tools-dialog');
    [...panel.querySelectorAll('nav button')].find(button => button.textContent === 'Compare PDFs').click();
    for (const [index, file] of [before, after].entries()) {
      const transfer = new DataTransfer();
      transfer.items.add(file);
      panel.querySelectorAll('input[type=file]')[index].files = transfer.files;
    }
    [...panel.querySelectorAll('button')].find(button => button.textContent === 'Show comparison').click();
    for (let i = 0; i < 100 && panel.querySelectorAll('canvas').length < 2; i++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    const visual = [...panel.querySelectorAll('article mark')].map(mark => mark.textContent);
    panel.close();

    const searchable = await searchPdfFiles([before, after], 'SECOND page');
    const [merged] = await transformPdfs('merge', [before, after]);
    const [rotated] = await transformPdfs('rotate', [before]);
    const [compressed] = await transformPdfs('compress', [before]);
    const token = await electronAPI.chooseBatchDestination();
    await electronAPI.writeBatchPdf(token, 'Merged.pdf', merged);
    let preservesExisting = false;
    try { await electronAPI.writeBatchPdf(token, 'Merged.pdf', rotated); }
    catch (error) { preservesExisting = /already exists/.test(error.message); }

    const app = window.docly;
    const studyDoc = await app.openFileFromBytes('Earlier.pdf', new Uint8Array(await before.arrayBuffer()));
    await app.study.loadHighlightsForDocument(studyDoc);
    const mark = app.study.addHighlight({ pageNum: 2, text: 'Orchard notes', docId: studyDoc.fingerprint });
    const count = app.documentTools.createStudySet();
    const duplicate = app.documentTools.createStudySet();
    const card = app.quizEngine.getAllCards().find(item => item.source?.highlightId === mark.id);
    const source = await app.documentTools.openStudySource(card.source);

    const scan = await PDFDocument.create();
    const page = scan.addPage();
    const canvas = document.createElement('canvas');
    canvas.width = 940;
    canvas.height = 220;
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'black';
    context.font = 'bold 64px sans-serif';
    context.fillText('ORCHARD CATALOG', 50, 125);
    const png = await scan.embedPng(canvas.toDataURL());
    page.drawImage(png, { x: 35, y: 480, width: 520, height: 120 });
    const scannedFile = new File([await scan.save()], 'Scan.pdf');
    const worker = await startOfflineOcr();
    let offline;
    let ocrResult;
    try {
      offline = await searchPdfFiles([scannedFile], 'orchard catalog', { getWorker: () => worker });
      const [bytes] = await transformPdfs('ocr', [scannedFile], { getWorker: () => worker });
      const task = openPdf(bytes);
      try { ocrResult = await pdfText(await (await task.promise).getPage(1)); }
      finally { await task.destroy(); }
    } finally { await worker.terminate(); }
    return {
      comparison: [diff.before[0].changed, diff.after[0].changed, visual],
      search: searchable.matches.map(match => [match.file.name, match.pageNum]),
      batch: [(await PDFDocument.load(merged)).getPageCount(), (await PDFDocument.load(rotated)).getPage(0).getRotation().angle,
        compressed.length <= before.size, preservesExisting],
      study: [count, duplicate, source, card.source.pageNum],
      ocr: [offline.matches.length, ocrResult]
    };
  })()`);
  assert.deepEqual(results.comparison, [true, true, ['Blue', 'Green']]);
  assert.deepEqual(results.search, [['Earlier.pdf', 2]]);
  assert.deepEqual(results.batch, [3, 90, true, true]);
  assert.ok(fs.statSync(path.join(destination, 'Merged.pdf')).size > 0);
  assert.deepEqual(results.study, [1, 0, true, 2]);
  assert.equal(results.ocr[0], 1, 'Folder search finds text from a scanned page');
  assert.match(results.ocr[1], /ORCHARD CATALOG/i, 'Batch OCR writes a searchable text layer');
  console.log('PASS: PDF comparison, page search, offline OCR, batch PDF copies and source-linked study sets.');
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
