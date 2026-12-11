const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow, dialog } = require('electron');
const { PDFDocument } = require('pdf-lib');

const root = process.env.DOCLY_TEST_ARTIFACTS || path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
const fixture = fs.mkdtempSync(path.join(root, 'portable-workspaces-'));
dialog.showSaveDialog = async (_win, options) => ({
  canceled: false, filePath: path.join(fixture, /\.json$/i.test(options.defaultPath) ? 'Library.json' : 'Review.pdf')
});
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  win.webContents.setBackgroundThrottling(false);
  if (win.webContents.isLoading()) await new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  const result = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    if (!d.portableWorkspace) return null;
    const pdf = await PDFLib.PDFDocument.create();
    pdf.addPage().drawText('Backup source. This is a second sentence.', { x: 35, y: 690 });
    const doc = await d.openFileFromBytes('Reference.pdf', await pdf.save());
    await d.readingLibrary.addBookmark(doc, 1, 'Portable marker');
    d.study.addHighlight({ pageNum: 1, text: 'Backup source', note: 'Portable finding', docId: doc.fingerprint });
    d.documentTools.createStudySet();
    const backup = await d.portableWorkspace.exportBackup();
    const copy = JSON.parse(backup);
    copy.study.readingLibrary[doc.fingerprint].filePath = 'foreign-machine/Reference.pdf';
    copy.study.readingLibrary[doc.fingerprint].bookmarks[0].label = 'Imported marker';
    copy.study.readingLibrary[doc.fingerprint].bookmarks[0].id = 'new-bookmark';
    copy.settings = { theme: 'theme-sepia', autosaveInterval: 0, aiEndpoint: 'https://example.invalid' };
    await d.portableWorkspace.importBackup(JSON.stringify(copy), true);
    const saved = await electronAPI.getStudyData();
    return [saved.readingLibrary[doc.fingerprint].bookmarks.map(mark => mark.label), saved.flashcards.length,
      saved.highlights[doc.fingerprint][0].note, saved.readingLibrary[doc.fingerprint].filePath || null,
      d.sessionManager.intervalSeconds, d.settings.settings.theme, d.settings.settings.aiEndpoint];
  })()`);
  assert.deepEqual(result, [['Portable marker', 'Imported marker'], 1, 'Portable finding', null,
    0, 'theme-sepia', 'http://127.0.0.1:11434']);
  const workspace = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    if (!d.portableWorkspace.saveWorkspace) return null;
    d.tabManager.createDocument('docx', 'Draft.docx', '<p>Workspace draft</p>');
    const saved = await d.portableWorkspace.saveWorkspace('Field notes');
    for (const doc of [...d.openDocuments]) d.tabManager.closeDocument(doc.id);
    await d.portableWorkspace.openWorkspace(saved.id);
    return [d.openDocuments.map(doc => doc.title), d.getActiveDocument().content];
  })()`);
  assert.deepEqual(workspace, [['Reference.pdf', 'Draft.docx'], '<p>Workspace draft</p>']);
  const reloaded = new Promise(resolve => win.webContents.once('did-finish-load', resolve));
  win.reload();
  await reloaded;
  const persisted = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    await d.portableWorkspace.study.init();
    const saved = d.portableWorkspace.workspaces().find(item => item.name === 'Field notes');
    await d.portableWorkspace.openWorkspace(saved.id);
    const prompt = document.getElementById('session-recovery-modal');
    if (prompt) prompt.style.display = 'none';
    return [d.openDocuments.length, d.getActiveDocument().title];
  })()`);
  assert.deepEqual(persisted, [2, 'Draft.docx'], 'Workspace opens with saved tabs after restart');
  const packet = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    const original = d.openDocuments.find(doc => doc.type === 'pdf');
    const { buildReviewPacket } = await import('./src/viewer/review-packet.js').catch(() => ({}));
    if (!buildReviewPacket) return null;
    const bytes = await buildReviewPacket(original.pdfBytes, [{ pageNum: 1, text: 'Backup source', note: 'Portable finding' }], 'Field review');
    const pdf = await PDFLib.PDFDocument.load(bytes);
    const annotation = pdf.context.lookup(pdf.getPage(0).node.Annots().get(0));
    return [pdf.getPageCount(), Boolean(annotation.get(PDFLib.PDFName.of('Dest')))];
  })()`);
  assert.deepEqual(packet, [2, true], 'Review packet links its summary to an included source page');
  const savedCopies = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    const source = d.openDocuments.find(doc => doc.type === 'pdf');
    d.tabManager.switchDocument(source.id);
    await d.pdfViewer.showDocument(source.id);
    const save = async (view, label, success) => {
      d.documentTools.open(view);
      const modal = document.querySelector('dialog.document-tools-dialog[open]');
      [...modal.querySelectorAll('button')].find(button => button.textContent === label).click();
      const status = modal.querySelector('[role=status]');
      for (let i = 0; i < 150 && status.textContent !== success; i++) await new Promise(resolve => setTimeout(resolve, 20));
      const output = status.textContent;
      modal.close();
      return output;
    };
    return [await save('backup', 'Export backup', 'Backup saved.'), await save('packet', 'Save review packet', 'Review packet saved.')];
  })()`);
  assert.deepEqual(savedCopies, ['Backup saved.', 'Review packet saved.']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(fixture, 'Library.json'), 'utf8')).type, 'docly-library-backup');
  assert.equal((await PDFDocument.load(fs.readFileSync(path.join(fixture, 'Review.pdf')))).getPageCount(), 2);
  if (process.platform === 'win32') {
    const wave = await win.webContents.executeJavaScript(`(async () => {
      const bytes = await electronAPI.synthesizeReading?.('Read this sample.', 1);
      if (!bytes) return null;
      return [String.fromCharCode(...bytes.slice(0, 4)), String.fromCharCode(...bytes.slice(8, 12)), bytes.length > 44];
    })()`);
    assert.deepEqual(wave, ['RIFF', 'WAVE', true], 'Windows produces a local audio stream');
    const playback = await win.webContents.executeJavaScript(`(async () => {
      const NativeAudio = window.Audio;
      window.Audio = class extends NativeAudio {
        constructor(url) { super(url); this.muted = true; }
      };
      const d = window.docly;
      d.documentTools.open('readAloud');
      const modal = document.querySelector('dialog.document-tools-dialog[open]');
      const find = (name) => [...modal.querySelectorAll('button')].find(button => button.textContent === name);
      const wait = async (condition) => {
        for (let i = 0; i < 200; i++) {
          if (condition()) return true;
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        return false;
      };
      const loaded = await wait(() => !find('Play').disabled);
      modal.querySelector('select').value = '0.7';
      find('Play').click();
      const speaking = await wait(() => !!find('Pause') && modal.querySelector('[aria-current=true]')?.textContent === 'Backup source.');
      if (speaking) find('Pause').click();
      const paused = !!find('Resume');
      if (paused) find('Resume').click();
      const advanced = await wait(() => modal.querySelector('[aria-current=true]')?.textContent === 'This is a second sentence.');
      find('Stop').click();
      modal.close();
      window.Audio = NativeAudio;
      return [loaded, speaking, paused, advanced];
    })()`);
    assert.deepEqual(playback, [true, true, true, true], 'Reading controls play, pause and advance the current sentence');
  }
  const scan = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    const pdf = await PDFLib.PDFDocument.create();
    const canvas = document.createElement('canvas');
    canvas.width = 930;
    canvas.height = 220;
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = 'black';
    context.font = 'bold 64px sans-serif';
    context.fillText('READABLE SCANNED PAGE', 30, 125);
    pdf.addPage().drawImage(await pdf.embedPng(canvas.toDataURL()), { x: 35, y: 480, width: 520, height: 120 });
    await d.openFileFromBytes('Scanning.pdf', await pdf.save());
    d.documentTools.open('readAloud');
    const modal = document.querySelector('dialog.document-tools-dialog[open]');
    const text = modal.querySelector('.read-aloud-transcript');
    for (let i = 0; i < 200 && !text.textContent; i++) await new Promise(resolve => setTimeout(resolve, 20));
    const result = text.textContent;
    modal.close();
    return result;
  })()`);
  assert.match(scan, /READABLE SCANNED PAGE/i, 'Read aloud extracts OCR text for an image-only PDF');
  const topics = await win.webContents.executeJavaScript(`(async () => {
    const d = window.docly;
    const { weakTopics } = await import('./src/study/portable-workspace.js');
    if (!weakTopics) return null;
    const first = d.quizEngine.createCard({ front: 'A', back: 'A', tag: 'Networking' });
    const second = d.quizEngine.createCard({ front: 'B', back: 'B', tag: 'Networking' });
    for (const [item, grade] of [[first, 1], [first, 4], [second, 2]]) d.quizEngine.reviewCard(item.id, grade);
    return weakTopics(d.quizEngine.getAllCards()).map(item => [item.topic, item.missed, item.attempts, item.cards.length]);
  })()`);
  assert.deepEqual(topics, [['Networking', 2, 3, 2]]);
  await win.webContents.executeJavaScript("window.docly.documentTools.open('weakSpots')");
  await win.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  fs.writeFileSync(path.join(fixture, 'weak-spots.png'), (await win.capturePage()).toPNG());
  console.log('PASS: portable backup, persistent workspaces, linked PDF review packets, local playback and weak-spot review.');
  console.log('Visual evidence: ' + fixture);
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
