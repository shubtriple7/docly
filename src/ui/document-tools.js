import { compareWords, openPdf, pdfText, readPdfFile, renderPdfCanvas, searchPdfFiles, startOfflineOcr, transformPdfs } from '../viewer/document-pdf-tools.js';

import { element, button, field } from './document-tool-controls.js';
import { dashboard, bookmarks, notes, library, organizer } from './study-tools.js';
import { ankiStudySet } from '../study/reading-library.js';
import { backup, workspaces, packet, weakSpots } from './portable-tools.js';
import { readAloud } from './read-aloud.js';

const additionalViews = { dashboard, bookmarks, notes, library, organizer, backup, workspaces, packet, readAloud, weakSpots };

const tools = {
  dashboard: 'Study dashboard',
  bookmarks: 'Bookmarks',
  notes: 'Notes library',
  library: 'Offline library',
  organizer: 'Page organizer',
  history: 'Recovery history',
  backup: 'Library backup',
  workspaces: 'Saved workspaces',
  packet: 'PDF review packet',
  readAloud: 'Read aloud',
  weakSpots: 'Study weak spots',
  compare: 'Compare PDFs',
  search: 'Search PDF folder',
  study: 'Study sets',
  batch: 'Batch PDF tools'
};

function filesInput(parent, label, directory = false, multiple = false) {
  const input = element('input');
  input.type = 'file';
  input.multiple = multiple;
  if (directory) input.webkitdirectory = true;
  else input.accept = '.pdf,application/pdf';
  return field(parent, label, input);
}

export class DocumentTools {
  constructor(app) {
    this.app = app;
  }

  open(selected = 'dashboard') {
    this.dialog?.close();
    const dialog = this.dialog = element('dialog', '', document.body);
    dialog.className = 'document-tools-dialog';
    dialog.setAttribute('aria-labelledby', 'document-tools-heading');
    const heading = element('h2', 'Document tools', dialog);
    heading.id = 'document-tools-heading';
    button('Close', dialog, () => dialog.close()).classList.add('document-tools-close');
    const workspace = element('div', '', dialog);
    workspace.className = 'document-tools-workspace';
    const navigation = element('nav', '', workspace);
    navigation.setAttribute('aria-label', 'Document tools');
    const content = element('section', '', workspace);
    const select = (name) => {
      this.job?.abort();
      this.cleanupView?.();
      this.cleanupView = null;
      for (const control of navigation.children) control.setAttribute('aria-pressed', String(control.textContent === tools[name]));
      content.replaceChildren();
      if (additionalViews[name]) additionalViews[name].call(this, content);
      else this[name](content);
    };
    for (const [name, label] of Object.entries(tools)) button(label, navigation, () => select(name));
    dialog.addEventListener('close', () => {
      if (dialog === this.dialog) {
        this.job?.abort();
        this.cleanupView?.();
      }
      dialog.remove();
    }, { once: true });
    select(selected);
    dialog.showModal();
  }

  async run(action, status, start) {
    this.job?.abort();
    const controller = this.job = new AbortController();
    let worker;
    const getWorker = () => worker ??= startOfflineOcr();
    start.disabled = true;
    try {
      await action(controller.signal, getWorker);
    } catch (error) {
      if (status.isConnected) status.textContent = controller.signal.aborted ? 'Cancelled.' : error.message;
    } finally {
      if (worker) await worker.then((item) => item.terminate()).catch(() => {});
      if (this.job === controller) this.job = null;
      start.disabled = false;
    }
  }

  async history(parent) {
    element('h3', tools.history, parent);
    const list = element('ul', '', parent);
    try {
      const entries = await window.electronAPI?.listRecoveryHistory() || [];
      if (!entries.length) element('li', 'No recoverable versions yet.', list);
      for (const entry of entries) {
        const item = element('li', '', list);
        element('span', entry.title + ' · ' + new Date(entry.timestamp).toLocaleString(), item);
        button('Open copy', item, async () => {
          try {
            const draft = await window.electronAPI.getRecoveryVersion(entry.id);
            if (!draft) throw new Error('This recovery version is no longer available.');
            this.dialog.close();
            await this.app.sessionManager.openHistoryCopy(draft);
          } catch (error) { this.app.toasts.show(error.message, 'warning'); }
        });
      }
    } catch (error) { element('li', error.message, list); }
  }

  compare(parent) {
    element('h3', tools.compare, parent);
    const left = filesInput(parent, 'Earlier revision');
    const right = filesInput(parent, 'Later revision');
    const index = element('input');
    index.type = 'number';
    index.min = '1';
    index.value = '1';
    field(parent, 'Page', index);
    const status = element('p', '', parent);
    status.setAttribute('role', 'status');
    const columns = element('div', '', parent);
    columns.className = 'document-tools-compare';
    const compare = button('Show comparison', parent, () => this.run(async (signal) => {
      const revisions = [left.files[0], right.files[0]];
      if (revisions.some((file) => !file)) throw new Error('Choose both revisions first.');
      status.textContent = 'Loading comparison…';
      const tasks = [];
      try {
        for (const file of revisions) tasks.push(openPdf(await readPdfFile(file)));
        const pdfs = await Promise.all(tasks.map((task) => task.promise));
        index.max = Math.max(...pdfs.map((pdf) => pdf.numPages));
        const pageNum = Math.min(Number(index.max), Math.max(1, Math.trunc(Number(index.value)) || 1));
        index.value = String(pageNum);
        const pages = await Promise.all(pdfs.map((pdf) => pageNum <= pdf.numPages ? pdf.getPage(pageNum) : null));
        const texts = await Promise.all(pages.map((page) => page ? pdfText(page) : ''));
        const previews = await Promise.all(pages.map((page) => page ? renderPdfCanvas(page) : null));
        const diff = compareWords(...texts);
        signal.throwIfAborted();
        columns.replaceChildren();
        const panels = revisions.map((file, side) => {
          const panel = element('article', '', columns);
          element('h4', file.name, panel);
          if (previews[side]) panel.appendChild(previews[side].canvas);
          else element('p', 'This revision has no page ' + pageNum + '.', panel);
          const excerpt = element('p', '', panel);
          for (const part of side ? diff.after : diff.before) {
            if (part.changed) element('mark', part.text, excerpt);
            else excerpt.append(part.text);
            excerpt.append(' ');
          }
          return panel;
        });
        let scrollOrigin = null;
        for (const [side, panel] of panels.entries()) {
          panel.addEventListener('scroll', () => {
            if (scrollOrigin === panel) return;
            const other = panels[1 - side];
            const range = panel.scrollHeight - panel.clientHeight;
            const target = range ? panel.scrollTop / range * (other.scrollHeight - other.clientHeight) : 0;
            if (Math.abs(other.scrollTop - target) > 1) {
              scrollOrigin = other;
              other.scrollTop = target;
              requestAnimationFrame(() => { scrollOrigin = null; });
            }
          }, { passive: true });
        }
        status.textContent = 'Page ' + pageNum + ' of ' + index.max +
          (diff.truncated ? ' · Text comparison shows the first 1,200 words per page.' :
            texts.some(Boolean) ? '' : ' · No searchable text on this page.');
      } finally {
        await Promise.allSettled(tasks.map((task) => task.destroy()));
      }
    }, status, compare));
    parent.insertBefore(compare, status);
    index.addEventListener('change', () => { if (left.files[0] && right.files[0]) compare.click(); });
  }

  search(parent) {
    element('h3', tools.search, parent);
    const directory = filesInput(parent, 'PDF folder', true, true);
    const query = field(parent, 'Search text', element('input'));
    query.type = 'search';
    const ocr = element('input');
    ocr.type = 'checkbox';
    ocr.checked = true;
    field(parent, 'Read scanned pages offline', ocr);
    const status = element('p', '', parent);
    status.setAttribute('role', 'status');
    const results = element('ul', '', parent);
    const start = button('Search folder', parent, () => this.run(async (signal, getWorker) => {
      const files = [...directory.files].filter((file) => /\.pdf$/i.test(file.name));
      if (!files.length || !query.value.trim()) throw new Error('Choose a folder containing PDFs and enter search text.');
      results.replaceChildren();
      const { matches, failures } = await searchPdfFiles(files, query.value, {
        signal, getWorker: ocr.checked ? getWorker : undefined,
        onProgress: (file, index) => { status.textContent = 'Searching ' + (index + 1) + ' of ' + files.length + ' · ' + file.name; }
      });
      signal.throwIfAborted();
      status.textContent = matches.length + (matches.length === 250 ? '+ matching pages' : ' matching pages') +
        (failures.length ? ' · ' + failures.length + ' files could not be searched.' : '');
      for (const match of matches) {
        const row = element('li', '', results);
        button((match.file.webkitRelativePath || match.file.name) + ' · Page ' + match.pageNum, row, async () => {
          const doc = await this.app.openFileFromDisk(match.file);
          if (doc) {
            this.dialog.close();
            this.app.pdfViewer.scrollToPage(match.pageNum);
          }
        });
        element('p', match.excerpt, row);
      }
    }, status, start));
    parent.insertBefore(start, status);
    parent.insertBefore(button('Cancel search', parent, () => this.job?.abort()), status);
  }

  study(parent) {
    element('h3', tools.study, parent);
    const active = this.app.getActiveDocument();
    const add = button('Make cards from this PDF’s highlights', parent, async () => {
      const created = this.createStudySet();
      if (created) this.app.toasts.show(created + ' cards added.', 'success');
      render();
    });
    add.disabled = active?.type !== 'pdf' || !active.fingerprint;
    const list = element('ul', '', parent);
    const render = () => {
      list.replaceChildren();
      const decks = new Map();
      for (const card of this.app.quizEngine.getAllCards()) {
        if (!card.source?.fingerprint) continue;
        if (!decks.has(card.source.fingerprint)) decks.set(card.source.fingerprint, []);
        decks.get(card.source.fingerprint).push(card);
      }
      if (!decks.size) element('li', 'No study sets yet. Highlight text in a PDF to create one.', list);
      for (const cards of decks.values()) {
        const row = element('li', '', list);
        element('span', cards[0].source.title + ' · ' + cards.length + ' cards', row);
        button('Export for Anki', row, () => {
          const name = cards[0].source.title.replace(/\.pdf$/i, '');
          this.app.downloadBlob(new Blob([ankiStudySet(cards)], { type: 'text/plain;charset=utf-8' }), name + ' - Anki.tsv');
        });
        button('Review set', row, () => {
          this.dialog.close();
          this.app.quizEngine.startFlashcardReview(cards, (source) => this.openStudySource(source));
        });
      }
    };
    render();
  }

  createStudySet() {
    const { study, quizEngine } = this.app;
    const active = this.app.getActiveDocument();
    if (active?.type !== 'pdf' || !active.fingerprint) return 0;
    const prior = new Set(quizEngine.getAllCards().filter((card) =>
      card.source?.fingerprint === active.fingerprint).map((card) => card.source.highlightId));
    let count = 0;
    for (const highlight of study.getAllHighlights(active.fingerprint)) {
      const text = highlight.text?.trim();
      if (!text || prior.has(highlight.id)) continue;
      const word = text.match(/[\p{L}\p{N}]{4,}/u)?.[0];
      quizEngine.createCard({
        front: word ? 'Complete the passage: ' + text.replace(word, '____') : 'Recall the highlighted passage on page ' + highlight.pageNum,
        back: highlight.note ? text + '\n' + highlight.note : text,
        tag: study.getTag(highlight.tag).label,
        pageNum: highlight.pageNum,
        source: { title: active.title, fingerprint: active.fingerprint, filePath: active.filePath,
          pageNum: highlight.pageNum, highlightId: highlight.id }
      });
      count++;
    }
    if (!count) this.app.toasts.show('No new highlights to turn into cards.', 'info');
    return count;
  }

  async openStudySource(source) {
    const app = this.app;
    let document = app.openDocuments.find((doc) => doc.fingerprint === source.fingerprint);
    const filePath = app.readingLibrary.get(source.fingerprint)?.filePath || source.filePath;
    if (document) app.tabManager.switchDocument(document.id);
    else if (filePath) {
      const file = await window.electronAPI?.readFileBytes(filePath);
      if (file?.bytes) document = await app.openFileFromBytes(source.title, new Uint8Array(file.bytes), null, filePath);
    }
    if (document && !document.fingerprint) await app.study.loadHighlightsForDocument(document);
    if (!document || document.fingerprint !== source.fingerprint) {
      app.toasts.show('Open the original PDF to view this passage.', 'info');
      return false;
    }
    await app.pdfViewer.showDocument(document.id);
    if (!app.study.jumpToHighlight(source.highlightId)) app.pdfViewer.scrollToPage(source.pageNum);
    return true;
  }

  batch(parent) {
    element('h3', tools.batch, parent);
    const input = filesInput(parent, 'Input PDFs', false, true);
    const operation = field(parent, 'Operation', element('select'));
    for (const [value, title] of [['merge', 'Merge in listed order'], ['rotate', 'Rotate all pages 90° clockwise'],
      ['compress', 'Compress (lossless)'], ['ocr', 'Make scanned pages searchable (English)']]) {
      element('option', title, operation).value = value;
    }
    element('h4', 'Input order', parent);
    const order = element('ol', '', parent);
    element('h4', 'Output files', parent);
    const outputs = element('ul', '', parent);
    const status = element('p', '', parent);
    status.setAttribute('role', 'status');
    let selected = [];
    const names = () => operation.value === 'merge' ? ['Merged.pdf'] : selected.map((file, index) =>
      (index + 1) + '-' + file.name.replace(/\.pdf$/i, '').slice(0, 170) + '-' + operation.value + '.pdf');
    const refresh = () => {
      outputs.replaceChildren();
      order.replaceChildren();
      for (const [index, file] of selected.entries()) {
        const row = element('li', file.name, order);
        if (operation.value === 'merge') {
          for (const [label, offset] of [['Move up', -1], ['Move down', 1]]) {
            const move = button(label, row, () => {
              const to = index + offset;
              [selected[to], selected[index]] = [selected[index], selected[to]];
              refresh();
            });
            move.disabled = index + offset < 0 || index + offset >= selected.length;
            move.setAttribute('aria-label', label + ' ' + file.name);
          }
        }
      }
      if (selected.length) names().forEach((name) => element('li', name, outputs));
    };
    input.addEventListener('change', () => { selected = [...input.files]; refresh(); });
    operation.addEventListener('change', refresh);
    const start = button('Choose output folder and run', parent, () => this.run(async (signal, getWorker) => {
      const files = [...selected];
      if (!files.length) throw new Error('Choose at least one PDF.');
      const kind = operation.value;
      const output = names();
      const destination = await window.electronAPI?.chooseBatchDestination();
      if (!destination) return;
      signal.throwIfAborted();
      const buffers = await transformPdfs(kind, files, { signal, getWorker, onProgress: (file, index) => {
        status.textContent = 'Processing ' + (index + 1) + ' of ' + files.length + ' · ' + file.name;
      } });
      let written = 0;
      try {
        for (const [index, name] of output.entries()) {
          signal.throwIfAborted();
          await window.electronAPI.writeBatchPdf(destination, name, buffers[index]);
          written++;
        }
      } catch (error) {
        if (signal.aborted) {
          status.textContent = 'Cancelled. ' + written + ' of ' + output.length + ' PDFs were saved.';
          return;
        }
        throw new Error(written + ' of ' + output.length + ' PDFs saved. ' + error.message);
      }
      status.textContent = written + ' PDF ' + (written === 1 ? 'copy saved.' : 'copies saved.');
    }, status, start));
    start.disabled = !window.electronAPI?.writeBatchPdf;
    button('Cancel batch', parent, () => this.job?.abort());
  }
}
