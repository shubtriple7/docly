/**
 * Docly Tab Manager
 * Manages multi-document tab lifecycle, switching, creation and close handlers.
 */

export class TabManager {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.nextDocId = 1;
    this.tabsBarElement = null;
  }

  init(tabsBarElement) {
    this.tabsBarElement = tabsBarElement;
    this.renderTabs();
  }

  createDocument(type = 'docx', title = null, initialContent = null, properties = {}) {
    const id = this.nextDocId++;
    const defaultTitles = {
      docx: 'Document 1.docx',
      xlsx: 'Spreadsheet 1.xlsx',
      pptx: 'Presentation 1.pptx',
      pdf: 'Untitled.pdf'
    };

    const docTitle = title || defaultTitles[type] || `File ${id}.${type}`;

    const newDoc = {
      id,
      type,
      title: docTitle,
      content: initialContent || '',
      isModified: false,
      edits: {},
      pdfData: null,
      scrollPos: 0,
      zoomLevel: 100,
      ...properties
    };

    const docs = [...this.store.getState().documents, newDoc];
    this.store.setState({ documents: docs, activeDocId: id });

    this.renderTabs();
    this.eventBus.emit('doc:created', newDoc);
    this.eventBus.emit('doc:switched', newDoc);
    return newDoc;
  }

  switchDocument(docId) {
    const { documents } = this.store.getState();
    const doc = documents.find((d) => d.id === docId);
    if (!doc) return;

    this.store.setState({ activeDocId: docId });
    this.renderTabs();
    this.eventBus.emit('doc:switched', doc);
  }

  closeDocument(docId) {
    const { documents, activeDocId } = this.store.getState();
    const remaining = documents.filter((d) => d.id !== docId);

    let nextActiveId = null;
    if (remaining.length > 0) {
      if (activeDocId === docId) {
        nextActiveId = remaining[remaining.length - 1].id;
      } else {
        nextActiveId = activeDocId;
      }
    }

    this.store.setState({
      documents: remaining,
      activeDocId: nextActiveId,
      currentView: remaining.length === 0 ? 'hub' : 'editor'
    });

    this.renderTabs();
    this.eventBus.emit('doc:closed', docId);

    if (nextActiveId) {
      const nextDoc = remaining.find((d) => d.id === nextActiveId);
      this.eventBus.emit('doc:switched', nextDoc);
    } else {
      this.eventBus.emit('view:changed', 'hub');
    }
  }

  getActiveDocument() {
    const { documents, activeDocId } = this.store.getState();
    return documents.find((d) => d.id === activeDocId) || null;
  }

  getOpenDocuments() {
    return this.store.getState().documents;
  }

  renderTabs() {
    if (!this.tabsBarElement) return;
    this.tabsBarElement.innerHTML = '';

    const { documents, activeDocId } = this.store.getState();

    documents.forEach((doc) => {
      const tab = document.createElement('div');
      const isActive = doc.id === activeDocId;
      tab.className = `doc-tab ${doc.type} ${isActive ? 'active' : ''}`;
      tab.dataset.docId = String(doc.id);

      const typeBadge =
        {
          docx: 'DOC',
          xlsx: 'XLS',
          pptx: 'PPT',
          pdf: 'PDF'
        }[doc.type] || doc.type.toUpperCase().slice(0, 3);

      tab.innerHTML = `
        <span class="badge-icon ${doc.type}">${typeBadge}</span>
        <span class="tab-title">${escapeHtml(doc.title)}</span>
        <button class="tab-close-btn" title="Close document">×</button>
      `;

      tab.addEventListener('click', (e) => {
        if (e.target.classList.contains('tab-close-btn')) {
          e.stopPropagation();
          this.closeDocument(doc.id);
        } else {
          this.switchDocument(doc.id);
        }
      });

      this.tabsBarElement.appendChild(tab);
    });
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
