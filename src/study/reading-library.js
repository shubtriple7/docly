import { globalStudyStore } from '../core/study-store.js';

export class ReadingLibrary {
  constructor(app, store = globalStudyStore) {
    this.app = app;
    this.store = store;
    this.resumeTargets = new WeakMap();
  }

  get(fingerprint) {
    return this.store.data.readingLibrary?.[fingerprint] ?? null;
  }

  entry(doc) {
    if (doc?.type !== 'pdf' || !doc.fingerprint) return null;
    const library = this.store.data.readingLibrary ??= {};
    const item = library[doc.fingerprint] ??= { bookmarks: [], pageNum: 1 };
    item.title = doc.title;
    if (doc.filePath) item.filePath = doc.filePath;
    item.fingerprint = doc.fingerprint;
    return item;
  }

  async opened(doc) {
    await this.store.init();
    if (!doc.fingerprint) await this.app.study.loadHighlightsForDocument(doc);
    const item = this.entry(doc);
    if (!item) return;
    doc.readingReady = true;
    const active = this.app.getActiveDocument() === doc && this.app.pdfViewer.activePdfId === doc.id;
    if (active && doc.filePath && item.pageNum > 1 && item.pageNum <= this.app.pdfViewer.pdfDoc?.numPages) {
      this.resumeTargets.set(doc, { page: item.pageNum, until: Date.now() + 1500 });
      this.app.pdfViewer.scrollToPage(item.pageNum);
    }
    this.queueSave();
  }

  visit(doc, page) {
    if (!doc?.readingReady || this.app.pdfViewer.activePdfId !== doc.id || !Number.isInteger(page) || page < 1) return;
    const target = this.resumeTargets.get(doc);
    if (target && page !== target.page && Date.now() < target.until) return;
    this.resumeTargets.delete(doc);
    const item = this.entry(doc);
    if (!item || item.pageNum === page) return;
    item.pageNum = page;
    this.queueSave();
  }

  queueSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { this.store.save(); }, 250);
  }

  async addBookmark(doc, pageNum, label) {
    await this.store.init();
    const item = this.entry(doc);
    const name = label.trim().slice(0, 120);
    if (!item || !name || !Number.isInteger(pageNum) || pageNum < 1) return null;
    const bookmark = { id: crypto.randomUUID(), pageNum, label: name };
    item.bookmarks.push(bookmark);
    await this.store.save();
    return bookmark;
  }

  async removeBookmark(doc, id) {
    const item = this.get(doc?.fingerprint);
    if (!item) return;
    item.bookmarks = item.bookmarks.filter((bookmark) => bookmark.id !== id);
    await this.store.save();
  }

  notes(query = '', tag = '') {
    const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return Object.entries(this.store.data.highlights || {}).flatMap(([fingerprint, highlights]) => {
      const source = this.get(fingerprint) || { fingerprint, title: 'PDF source' };
      return highlights.filter((item) => (!tag || item.tag === tag) &&
        terms.every((term) => [item.text, item.note, source.title].join(' ').toLowerCase().includes(term)))
        .map((item) => ({ ...item, source: { ...source, pageNum: item.pageNum, highlightId: item.id } }));
    }).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }
}

export function studyQueue(cards, now = Date.now()) {
  const ordered = [...cards].sort((a, b) => (a.nextReviewDate || 0) - (b.nextReviewDate || 0));
  const due = ordered.filter((card) => (card.nextReviewDate || 0) <= now);
  const missed = ordered.filter((card) => Number.isInteger(card.lastGrade) && card.lastGrade < 3);
  const latest = cards.filter((card) => card.source?.fingerprint && card.lastReviewed)
    .sort((a, b) => b.lastReviewed - a.lastReviewed)[0];
  return { due, missed, resume: latest ? ordered.filter((card) => card.source?.fingerprint === latest.source.fingerprint) : [] };
}

export function ankiStudySet(cards) {
  const field = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
  return '#separator:tab\n#html:false\n#columns:Front\tBack\tTags\n#tags column:3\n' +
    cards.map((card) => {
      const source = card.source?.title ? '\n\nSource: ' + card.source.title + ', page ' + card.source.pageNum : '';
      const tags = String(card.tag || 'Study').trim().replace(/\s+/g, '_');
      return [field(card.front), field(card.back + source), field('Docly ' + tags)].join('\t');
    }).join('\n') + '\n';
}
