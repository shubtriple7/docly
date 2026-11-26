import { element, button, field } from './document-tool-controls.js';
import { studyQueue } from '../study/reading-library.js';
import { cachedFolder, forgetFolder, refreshFolder, searchLibrary } from '../study/offline-library.js';
import { renderPdfCanvas } from '../viewer/document-pdf-tools.js';

function statusLine(parent) {
  const status = element('p', '', parent);
  status.setAttribute('role', 'status');
  return status;
}

export function dashboard(parent) {
  element('h3', 'Study dashboard', parent);
  const queue = studyQueue(this.app.quizEngine.getAllCards());
  const rows = element('div', '', parent);
  rows.className = 'document-tools-rows';
  for (const [label, cards, detail, action] of [
    ['Due today', queue.due, 'Cards ready to review', 'Start review'],
    ['Missed cards', queue.missed, 'Cards you last graded below 3', 'Review missed'],
    ['Continue a set', queue.resume, queue.resume[0]?.source?.title || 'Your most recently reviewed PDF', 'Resume set']
  ]) {
    const row = element('div', '', rows);
    const description = element('div', '', row);
    element('h4', label, description);
    element('p', detail, description);
    element('strong', String(cards.length), row).setAttribute('aria-label', cards.length + ' cards');
    const review = button(action, row, () => {
      this.dialog.close();
      this.app.quizEngine.startFlashcardReview(cards, (source) => this.openStudySource(source));
    });
    review.disabled = cards.length === 0;
    if (label === 'Due today') review.classList.add('workspace-button-primary');
  }
  if (!this.app.quizEngine.getAllCards().length) {
    element('p', 'Create a study set from highlights to get your first cards.', parent);
  }
}

export function bookmarks(parent) {
  element('h3', 'Bookmarks', parent);
  const app = this.app;
  const doc = app.getActiveDocument();
  if (doc?.type !== 'pdf' || !doc.fingerprint) {
    element('p', 'Open a PDF to name and revisit its pages.', parent);
    return;
  }
  const page = app.thumbnails.activePageNum || 1;
  const form = element('form', '', parent);
  const input = field(form, 'Bookmark for page ' + page, element('input'));
  input.required = true;
  input.maxLength = 120;
  input.placeholder = 'Bookmark name';
  const save = element('button', 'Add bookmark', form);
  save.className = 'workspace-button';
  const status = statusLine(parent);
  const list = element('ul', '', parent);
  const render = () => {
    list.replaceChildren();
    const record = app.readingLibrary.get(doc.fingerprint);
    if (!record?.bookmarks.length) element('li', 'No bookmarks for this PDF.', list);
    for (const bookmark of record?.bookmarks || []) {
      const row = element('li', '', list);
      button(bookmark.label + ' · Page ' + bookmark.pageNum, row, () => {
        this.dialog.close();
        app.pdfViewer.scrollToPage(bookmark.pageNum);
      });
      const remove = button('Remove', row, async () => {
        await app.readingLibrary.removeBookmark(doc, bookmark.id);
        status.textContent = 'Bookmark removed.';
        render();
      });
      remove.setAttribute('aria-label', 'Remove bookmark ' + bookmark.label);
    }
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (await app.readingLibrary.addBookmark(doc, page, input.value)) {
      status.textContent = 'Bookmark added.';
      input.value = '';
      render();
    }
  });
  render();
}

export function notes(parent) {
  element('h3', 'Notes library', parent);
  const query = field(parent, 'Find highlights and notes', element('input'));
  query.type = 'search';
  const tags = field(parent, 'Tag', element('select'));
  element('option', 'All tags', tags).value = '';
  for (const [key, tag] of Object.entries(this.app.study.tags || {})) element('option', tag.label, tags).value = key;
  const status = statusLine(parent);
  const list = element('ul', '', parent);
  const render = () => {
    const results = this.app.readingLibrary.notes(query.value, tags.value);
    list.replaceChildren();
    status.textContent = results.length ? results.length + ' matching notes and highlights' : 'No matching notes or highlights.';
    for (const item of results.slice(0, 150)) {
      const row = element('li', '', list);
      button(item.source.title + ' · Page ' + item.pageNum, row, async () => {
        if (await this.openStudySource(item.source)) this.dialog.close();
      });
      element('p', item.text, row);
      if (item.note) element('p', item.note, row).className = 'document-tools-note';
    }
    if (results.length > 150) status.textContent += ' · Refine your search to show more.';
  };
  query.addEventListener('input', render);
  tags.addEventListener('change', render);
  render();
}

export async function library(parent) {
  element('h3', 'Offline library', parent);
  if (!window.electronAPI?.getLibraryFolders) {
    element('p', 'The offline library is available in the desktop app.', parent);
    return;
  }
  const folders = element('ul', '', parent);
  const status = statusLine(parent);
  const controls = element('div', '', parent);
  const query = field(parent, 'Search indexed PDFs', element('input'));
  query.type = 'search';
  const results = element('ul', '', parent);
  let roots = [];
  let searchId = 0;
  const loadFolders = async () => {
    roots = await window.electronAPI.getLibraryFolders();
    folders.replaceChildren();
    if (!roots.length) element('li', 'Add a folder, then refresh to index its PDFs.', folders);
    for (const root of roots) {
      const row = element('li', '', folders);
      const cached = await cachedFolder(root);
      element('span', root + ' · ' + cached.length + ' indexed', row);
      const remove = button('Remove folder', row, async () => {
        try {
          this.job?.abort();
          await forgetFolder(root);
          await loadFolders();
          results.replaceChildren();
          status.textContent = 'Folder removed from the index.';
        } catch (error) { status.textContent = error.message; }
      });
      remove.setAttribute('aria-label', 'Remove folder ' + root);
    }
    refresh.disabled = roots.length === 0;
  };
  button('Add folder', controls, async () => {
    try {
      if (await window.electronAPI.addLibraryFolder()) await loadFolders();
    } catch (error) { status.textContent = error.message; }
  });
  const refresh = button('Refresh library', controls, () => this.run(async (signal, getWorker) => {
    let updated = 0;
    let reused = 0;
    let skipped = 0;
    let partial = 0;
    let limited = false;
    for (const root of roots) {
      signal.throwIfAborted();
      try {
        const reply = await refreshFolder(root, { signal, getWorker, onProgress: (file, index, count) => {
          status.textContent = 'Indexing ' + file.relative + ' · ' + (index + 1) + ' of ' + count;
        } });
        updated += reply.updated;
        reused += reply.reused;
        skipped += reply.skipped;
        partial += reply.partial;
        limited ||= reply.truncated;
      } catch {
        signal.throwIfAborted();
        skipped++;
      }
    }
    await loadFolders();
    status.textContent = updated + ' updated · ' + reused + ' reused' +
      (skipped ? ' · ' + skipped + ' skipped' : '') + (partial ? ' · ' + partial + ' partially indexed' : '') +
      (limited ? ' · Folder size limit reached' : '');
  }, status, refresh));
  button('Cancel refresh', controls, () => this.job?.abort());
  const search = async () => {
    const id = ++searchId;
    try {
      const matches = await searchLibrary(roots, query.value);
      if (id !== searchId) return;
      results.replaceChildren();
      if (!query.value.trim()) return;
      status.textContent = matches.length + (matches.length === 250 ? '+' : '') + ' matching pages';
      for (const match of matches) {
        const row = element('li', '', results);
        button(match.relative + ' · Page ' + match.pageNum, row, async () => {
          try {
            const source = await window.electronAPI.readLibraryPdf(match.root, match.relative, true);
            const doc = await this.app.openFileFromBytes(source.fileName, new Uint8Array(source.bytes), null, source.filePath);
            if (doc) {
              this.dialog.close();
              this.app.pdfViewer.scrollToPage(match.pageNum);
            }
          } catch (error) { status.textContent = error.message; }
        });
        element('p', match.excerpt, row);
      }
    } catch (error) { if (id === searchId) status.textContent = error.message; }
  };
  let timer;
  query.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(search, 180);
  });
  try { await loadFolders(); } catch (error) { status.textContent = error.message; }
}

export function pageRanges(input, pageCount) {
  const ranges = input.split(',');
  if (ranges.length > 100) throw new Error('Choose up to 100 page ranges.');
  return ranges.map((range) => {
    const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(range);
    if (!match) throw new Error('Enter ranges such as 1–3, 4–6 using a hyphen.');
    const start = Number(match[1]);
    const end = Number(match[2] || start);
    if (start < 1 || end < start || end > pageCount) throw new Error('Each range must be within pages 1–' + pageCount + '.');
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  });
}

export async function copyPages(bytes, groups) {
  const { PDFDocument } = window.PDFLib;
  const source = await PDFDocument.load(bytes);
  const result = [];
  for (const group of groups) {
    const pdf = await PDFDocument.create();
    for (const page of await pdf.copyPages(source, group.map((number) => number - 1))) pdf.addPage(page);
    result.push(await pdf.save());
  }
  return result;
}

export function organizer(parent) {
  element('h3', 'Page organizer', parent);
  const app = this.app;
  const doc = app.getActiveDocument();
  const pdf = app.pdfViewer.pdfDoc;
  if (doc?.type !== 'pdf' || !pdf || app.pdfViewer.activePdfId !== doc.id) {
    element('p', 'Open a PDF to reorder, extract, or split its pages.', parent);
    return;
  }
  const order = Array.from({ length: pdf.numPages }, (_, index) => index + 1);
  const selected = new Set();
  const controls = element('div', '', parent);
  controls.className = 'document-tools-organizer-actions';
  const status = statusLine(parent);
  const list = element('ol', '', parent);
  list.className = 'document-tools-pages';
  const split = field(parent, 'Split ranges in the displayed order', element('input'));
  split.placeholder = '1-3, 4-6';
  let observer;
  let dragging = null;
  const movePage = (from, to) => {
    const [page] = order.splice(from, 1);
    order.splice(to, 0, page);
    render();
  };
  const render = () => {
    observer?.disconnect();
    list.replaceChildren();
    observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        observer.unobserve(target);
        pdf.getPage(Number(target.dataset.page)).then((page) => renderPdfCanvas(page, 145)).then(({ canvas }) => {
          if (target.isConnected) target.appendChild(canvas);
        }).catch(() => {});
      }
    }, { rootMargin: '80px' });
    for (const [index, page] of order.entries()) {
      const item = element('li', '', list);
      const preview = element('div', '', item);
      preview.className = 'document-tools-page-preview';
      preview.dataset.page = page;
      preview.draggable = true;
      preview.title = 'Drag to reorder page ' + page;
      preview.addEventListener('dragstart', (event) => {
        dragging = page;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(page));
      });
      preview.addEventListener('dragend', () => { dragging = null; });
      item.addEventListener('dragover', (event) => {
        if (dragging !== null) event.preventDefault();
      });
      item.addEventListener('drop', (event) => {
        if (dragging === null) return;
        event.preventDefault();
        const from = order.indexOf(dragging);
        dragging = null;
        if (from !== index) movePage(from, index);
      });
      observer.observe(preview);
      const check = element('input');
      check.type = 'checkbox';
      check.checked = selected.has(page);
      field(item, 'Page ' + page, check);
      check.addEventListener('change', () => {
        if (check.checked) selected.add(page);
        else selected.delete(page);
      });
      const position = element('div', '', item);
      position.className = 'document-tools-page-controls';
      for (const [label, offset, arrow] of [['Move left', -1, '←'], ['Move right', 1, '→']]) {
        const move = button(arrow, position, () => {
          const to = index + offset;
          movePage(index, to);
          (list.querySelector('[data-move="' + page + ':' + offset + '"]:not(:disabled)') ||
            list.querySelector('[data-move="' + page + ':' + -offset + '"]:not(:disabled)'))?.focus();
        });
        move.dataset.move = page + ':' + offset;
        move.setAttribute('aria-label', label + ' page ' + page);
        move.title = label;
        move.disabled = index + offset < 0 || index + offset >= order.length;
      }
    }
  };
  const save = (label, suffix, ranges) => {
    const control = button(label, controls, () => this.run(async (signal) => {
      const sets = ranges();
      if (sets.some((pages) => !pages.length)) throw new Error('Select at least one page to extract.');
      if (app.getActiveDocument() !== doc) throw new Error('Return to the original PDF.');
      const bytes = await app.exporter.exportPdf(null, { download: false, preserveOriginal: true });
      if (!bytes) return;
      const copies = await copyPages(bytes, sets);
      signal.throwIfAborted();
      const base = doc.title.replace(/\.pdf$/i, '').slice(0, 160);
      if (copies.length === 1) {
        const name = base + '-' + suffix + '.pdf';
        const destination = await window.electronAPI?.saveFileDialog(name);
        if (!destination) return;
        signal.throwIfAborted();
        if (!/\.pdf$/i.test(destination)) throw new Error('Choose a .pdf filename.');
        const reply = await window.electronAPI.saveFileBytes(destination, copies[0]);
        if (!reply.success) throw new Error(reply.error);
      } else {
        const destination = await window.electronAPI?.chooseBatchDestination();
        if (!destination) return;
        for (const [index, copy] of copies.entries()) {
          signal.throwIfAborted();
          try { await window.electronAPI.writeBatchPdf(destination, base + '-' + suffix + '-' + (index + 1) + '.pdf', copy); }
          catch (error) { throw new Error(index + ' of ' + copies.length + ' copies saved. ' + error.message); }
        }
      }
      status.textContent = copies.length + (copies.length === 1 ? ' PDF copy saved.' : ' PDF copies saved.');
    }, status, control));
    control.disabled = !window.electronAPI?.saveFileDialog;
  };
  save('Save reordered copy', 'reordered', () => [order.slice()]);
  save('Extract selected', 'extracted', () => [order.filter((page) => selected.has(page))]);
  save('Split ranges', 'split', () => pageRanges(split.value, order.length).map((range) => range.map((index) => order[index - 1])));
  this.cleanupView = () => observer?.disconnect();
  render();
}
