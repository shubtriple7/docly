import { element, button, field } from './document-tool-controls.js';
import { maxBackupBytes, weakTopics } from '../study/portable-workspace.js';
import { buildReviewPacket } from '../viewer/review-packet.js';

function statusLine(parent) {
  const status = element('p', '', parent);
  status.setAttribute('role', 'status');
  return status;
}

async function saveCopy(app, name, bytes, choose) {
  if (!window.electronAPI?.saveFileBytes) {
    app.downloadBlob(new Blob([bytes]), name);
    return true;
  }
  const destination = await choose();
  if (!destination) return false;
  const extension = name.slice(name.lastIndexOf('.'));
  if (!destination.toLowerCase().endsWith(extension)) throw new Error('Choose a ' + extension + ' filename.');
  const result = await window.electronAPI.saveFileBytes(destination, bytes);
  if (!result.success) throw new Error(result.error || 'The file could not be written.');
  return true;
}

export function backup(parent) {
  element('h3', 'Library backup', parent);
  element('p', 'Save a portable copy of your bookmarks, notes, cards, and selected preferences.', parent);
  const status = statusLine(parent);
  const download = button('Export backup', parent, () => this.run(async (signal) => {
    const raw = await this.app.portableWorkspace.exportBackup();
    signal.throwIfAborted();
    const saved = await saveCopy(this.app, 'Docly-library-backup.json', new TextEncoder().encode(raw),
      () => window.electronAPI.saveLibraryBackupDialog());
    if (saved) status.textContent = 'Backup saved.';
  }, status, download));
  download.classList.add('workspace-button-primary');
  element('h4', 'Import backup', parent);
  const file = field(parent, 'Choose a Docly backup', element('input'));
  file.type = 'file';
  file.accept = '.json,application/json';
  const preview = element('p', '', parent);
  const settings = element('input');
  settings.type = 'checkbox';
  field(parent, 'Apply the backup’s display and autosave preferences', settings);
  let raw;
  file.addEventListener('change', async () => {
    raw = null;
    load.disabled = true;
    preview.textContent = '';
    const selected = file.files[0];
    if (!selected) return;
    try {
      if (selected.size > maxBackupBytes) throw new Error('The backup exceeds 16 MB.');
      const contents = await selected.text();
      const { study } = this.app.portableWorkspace.previewBackup(contents);
      if (selected !== file.files[0]) return;
      raw = contents;
      const notes = Object.values(study.highlights).reduce((total, items) => total + items.length, 0);
      const marks = Object.values(study.readingLibrary).reduce((total, item) => total + item.bookmarks.length, 0);
      preview.textContent = [notes + ' notes and highlights', marks + ' bookmarks', study.flashcards.length + ' cards'].join(' · ');
      load.disabled = false;
    } catch (error) { status.textContent = error.message; }
  });
  const load = button('Merge backup', parent, () => this.run(async () => {
    if (!raw) return;
    await this.app.portableWorkspace.importBackup(raw, settings.checked);
    status.textContent = 'Backup merged into this library.';
  }, status, load));
  load.disabled = true;
}

export function workspaces(parent) {
  element('h3', 'Saved workspaces', parent);
  const service = this.app.portableWorkspace;
  const form = element('form', '', parent);
  const name = field(form, 'Workspace name', element('input'));
  name.maxLength = 100;
  name.required = true;
  name.placeholder = 'Course or project';
  const submit = element('button', 'Save open tabs', form);
  submit.className = 'workspace-button workspace-button-primary';
  submit.disabled = this.app.openDocuments.length === 0;
  const status = statusLine(parent);
  const list = element('ul', '', parent);
  list.className = 'portable-workspace-list';
  const render = () => {
    list.replaceChildren();
    if (!service.workspaces().length) element('li', 'No saved workspaces yet.', list);
    for (const item of service.workspaces()) {
      const row = element('li', '', list);
      const detail = element('div', '', row);
      element('strong', item.name, detail);
      element('p', item.snapshot.documents.map((doc) => doc.title).join(' · '), detail);
      const actions = element('div', '', row);
      button('Open tabs', actions, async () => {
        try {
          this.dialog.close();
          await service.openWorkspace(item.id);
        } catch (error) { this.app.toasts.show(error.message, 'error'); }
      });
      const remove = button('Remove', actions, async () => {
        if (remove.dataset.confirm !== 'true') {
          remove.dataset.confirm = 'true';
          remove.textContent = 'Confirm removal';
          return;
        }
        try {
          await service.removeWorkspace(item.id);
          status.textContent = 'Workspace removed.';
          render();
        } catch (error) { status.textContent = error.message; }
      });
    }
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await service.saveWorkspace(name.value);
      name.value = '';
      status.textContent = 'Workspace saved.';
      render();
    } catch (error) { status.textContent = error.message; }
    finally { submit.disabled = false; }
  });
  render();
}

export function packet(parent) {
  element('h3', 'PDF review packet', parent);
  const doc = this.app.getActiveDocument();
  if (doc?.type !== 'pdf' || !doc.fingerprint) {
    element('p', 'Open a PDF with highlighted findings to create a packet.', parent);
    return;
  }
  const findings = this.app.study.getAllHighlights(doc.fingerprint).filter((item) => item.text || item.note);
  if (!findings.length) {
    element('p', 'Add a highlight or note to this PDF before creating a packet.', parent);
    return;
  }
  const title = field(parent, 'Packet title', element('input'));
  title.value = doc.title.replace(/\.pdf$/i, '') + ' review';
  title.maxLength = 110;
  const status = statusLine(parent);
  const list = element('ul', '', parent);
  list.className = 'portable-packet-findings';
  const selections = findings.map((item) => {
    const row = element('li', '', list);
    const input = element('input');
    input.type = 'checkbox';
    input.checked = findings.length <= 250;
    field(row, 'Page ' + item.pageNum + ' · ' + (item.text || item.note).slice(0, 190), input);
    if (item.text && item.note) element('p', item.note.slice(0, 190), row);
    return input;
  });
  const start = button('Save review packet', parent, () => this.run(async (signal) => {
    const selected = findings.filter((_, index) => selections[index].checked);
    if (!selected.length) throw new Error('Choose at least one finding.');
    if (this.app.getActiveDocument() !== doc) throw new Error('Return to the PDF to export this packet.');
    const source = await this.app.exporter.exportPdf(null, { download: false, preserveOriginal: true });
    if (!source) return;
    const bytes = await buildReviewPacket(source, selected, title.value);
    signal.throwIfAborted();
    const name = (title.value.trim() || 'Review packet').replace(/[<>:"/\\|?*]/g, '-') + '.pdf';
    if (await saveCopy(this.app, name, bytes, () => window.electronAPI.saveFileDialog(name))) {
      status.textContent = 'Review packet saved.';
    }
  }, status, start));
  start.classList.add('workspace-button-primary');
}

export function weakSpots(parent) {
  element('h3', 'Study weak spots', parent);
  const topics = weakTopics(this.app.quizEngine.getAllCards());
  if (!topics.length) {
    element('p', 'Topics appear here after you miss cards in a review.', parent);
    return;
  }
  const rows = element('div', '', parent);
  rows.className = 'document-tools-rows';
  for (const item of topics) {
    const row = element('div', '', rows);
    const description = element('div', '', row);
    element('h4', item.topic, description);
    element('p', item.missed + ' missed across ' + item.attempts + ' reviews', description);
    const rate = Math.round(item.missed * 100 / item.attempts) + '%';
    element('strong', rate, row).setAttribute('aria-label', rate + ' missed');
    button('Review topic', row, () => {
      this.dialog.close();
      this.app.quizEngine.startFlashcardReview(item.cards.slice(0, 12), (source) => this.openStudySource(source));
    });
  }
}
