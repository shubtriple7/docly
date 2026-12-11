/** Local file library shared by the home and editor workspaces. */

export class HubView {
  constructor(store, eventBus, tabManager) {
    this.store = store;
    this.eventBus = eventBus;
    this.tabManager = tabManager;
    this.view = 'recent';
    this.filter = 'all';
    this.search = '';
    this.starred = new Set();
    try {
      const stored = JSON.parse(localStorage.getItem('docly_starred_files') || '[]');
      if (Array.isArray(stored)) this.starred = new Set(stored.filter((path) => typeof path === 'string'));
    } catch {}
    try {
      const recent = JSON.parse(localStorage.getItem('docly_recent_files') || '[]');
      this.recentFiles = Array.isArray(recent) ? recent.filter((item) =>
        item && typeof item.name === 'string' && typeof item.path === 'string'
      ) : [];
    } catch {
      this.recentFiles = [];
    }
  }

  recordRecent(doc) {
    this.recentFiles = [
      { name: doc.title, type: doc.type, date: new Date().toLocaleString(), path: doc.filePath },
      ...this.recentFiles.filter((item) => item.path !== doc.filePath)
    ].slice(0, 50);
    try {
      localStorage.setItem('docly_recent_files', JSON.stringify(this.recentFiles));
    } catch {}
    this.updateDocument(this.tabManager.getActiveDocument());
  }

  init() {
    this.lists = [...document.querySelectorAll('[data-workspace-files]')];
    this.filters = [...document.querySelectorAll('[data-workspace-filter]')];
    this.views = [...document.querySelectorAll('[data-workspace-view]')];
    this.inputs = [...document.querySelectorAll('[data-workspace-search]')];
    this.starButton = document.getElementById('workspace-star-btn');
    this.views.forEach((button) => button.addEventListener('click', () => {
      this.view = button.dataset.workspaceView;
      this.renderRecentTable();
    }));
    this.filters.forEach((button) => button.addEventListener('click', () => {
      this.filter = button.dataset.workspaceFilter;
      this.renderRecentTable();
    }));
    this.inputs.forEach((input) => input.addEventListener('input', () => {
      this.search = input.value;
      this.renderRecentTable();
    }));
    this.starButton.addEventListener('click', () => {
      const doc = this.tabManager.getActiveDocument();
      if (!doc?.filePath) return;
      if (this.starred.has(doc.filePath)) this.starred.delete(doc.filePath);
      else this.starred.add(doc.filePath);
      try {
        localStorage.setItem('docly_starred_files', JSON.stringify([...this.starred]));
      } catch {}
      this.updateDocument(doc);
    });
    this.updateDocument(null);
    this.bindDragDrop();
  }

  updateDocument(doc) {
    const title = document.getElementById('workspace-document-title');
    const description = document.getElementById('workspace-document-description');
    document.getElementById('workspace-reader-toolbar').hidden = doc?.type !== 'pdf';
    title.textContent = doc?.title || '';
    description.textContent = doc ? doc.type.toUpperCase() + (doc.officeBytes ? ' · Read-only preview' : '') : '';
    const starred = Boolean(doc?.filePath && this.starred.has(doc.filePath));
    this.starButton.disabled = !doc?.filePath;
    this.starButton.setAttribute('aria-pressed', String(starred));
    this.starButton.setAttribute('aria-label', starred ? 'Remove star' : 'Star document');
    this.renderRecentTable();
  }

  renderRecentTable() {
    const currentPath = this.tabManager.getActiveDocument()?.filePath;
    const query = this.search.trim().toLowerCase();
    const office = new Set(['docx', 'xlsx', 'pptx']);
    const filtered = this.recentFiles.filter((file) => {
      const type = String(file.type || '').toLowerCase();
      return file.name.toLowerCase().includes(query)
        && (this.view !== 'starred' || this.starred.has(file.path))
        && (this.filter === 'all' || (this.filter === 'pdf' ? type === 'pdf' : office.has(type)));
    });
    this.inputs.forEach((input) => {
      if (input.value !== this.search) input.value = this.search;
    });
    this.views.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.workspaceView === this.view)));
    this.filters.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.workspaceFilter === this.filter)));
    for (const list of this.lists) {
      const library = list.closest('.workspace-library');
      library.querySelector('[data-workspace-list-title]').textContent = this.view === 'starred' ? 'Starred files' : 'Recent files';
      library.querySelector('[data-workspace-count]').textContent = filtered.length + (filtered.length === 1 ? ' file' : ' files');
      list.replaceChildren();
      if (filtered.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'workspace-empty';
        empty.textContent = query || this.filter !== 'all' ? 'No files match.' :
          this.view === 'starred' ? 'No starred files yet.' : 'No recent files yet.';
        list.appendChild(empty);
        continue;
      }
      for (const file of filtered) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'workspace-file btn-open-recent file-cell';
        if (file.path === currentPath) button.setAttribute('aria-current', 'true');
        button.title = file.name;
        button.addEventListener('click', () => this.openRecent(file));

        const badge = document.createElement('span');
        badge.className = 'workspace-file-badge';
        const type = String(file.type || 'file').toLowerCase();
        badge.dataset.format = type;
        badge.textContent = type.toUpperCase();

        const details = document.createElement('span');
        details.className = 'workspace-file-details';
        const label = document.createElement('strong');
        label.textContent = file.name;
        const date = document.createElement('span');
        date.textContent = typeof file.date === 'string' ? file.date : '';
        details.append(label, date);
        button.append(badge, details);
        if (this.starred.has(file.path)) {
          const starred = document.createElement('span');
          starred.className = 'workspace-file-star';
          starred.setAttribute('aria-label', 'Starred');
          button.appendChild(starred);
        }
        list.appendChild(button);
      }
    }
  }

  openRecent(file) {
    if (this.store.getState().currentView === 'editor') {
      const opened = this.store.getState().documents.find((doc) => doc.filePath === file.path);
      if (opened) {
        this.tabManager.switchDocument(opened.id);
        return;
      }
    }
    this.eventBus.emit('file:open-recent', file);
  }

  bindDragDrop() {
    const dropZone = document.getElementById('hub-drop-zone');
    const hubView = document.getElementById('hub-view');

    const setDragState = (active) => {
      if (dropZone) {
        if (active) {
          dropZone.classList.add('drag-active');
        } else {
          dropZone.classList.remove('drag-active');
        }
      }
    };

    // 1. Drop zone handlers
    if (dropZone) {
      dropZone.addEventListener('dragenter', (e) => {
        e.preventDefault();
        setDragState(true);
      });

      dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragState(true);
      });

      dropZone.addEventListener('dragleave', (e) => {
        e.preventDefault();
        setDragState(false);
      });

      dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragState(false);

        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
          this.eventBus.emit('file:dropped', files[0]);
        }
      });
    }

    // 2. Hub view entire main page handlers
    if (hubView) {
      hubView.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragState(true);
      });

      hubView.addEventListener('dragleave', (e) => {
        if (e.relatedTarget === null || !hubView.contains(e.relatedTarget)) {
          setDragState(false);
        }
      });

      hubView.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragState(false);

        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
          this.eventBus.emit('file:dropped', files[0]);
        }
      });
    }
  }
}
