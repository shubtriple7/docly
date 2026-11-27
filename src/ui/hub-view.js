/**
 * Docly Hub View
 * The ONLYOFFICE Desktop Start Hub with Recent Files table, search filter,
 * drag-and-drop file opening, and quick creation cards.
 */

export class HubView {
  constructor(store, eventBus, tabManager) {
    this.store = store;
    this.eventBus = eventBus;
    this.tabManager = tabManager;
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
    this.renderRecentTable();
  }

  init() {
    this.bindCreateCards();
    this.bindOpenButton();
    this.renderRecentTable();
    this.bindSearchFilter();
    this.bindDragDrop();
  }

  bindCreateCards() {
    document.querySelectorAll('[data-create-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const type = btn.dataset.createType;
        this.tabManager.createDocument(type);
        this.eventBus.emit('view:changed', 'editor');
      });
    });
  }

  bindOpenButton() {
    const openBtn = document.getElementById('hub-open-file-btn');
    if (openBtn) {
      openBtn.addEventListener('click', (e) => {
        e.preventDefault();
        this.eventBus.emit('file:open-prompt');
      });
    }
  }

  renderRecentTable(filter = '') {
    const tbody = document.getElementById('hub-recent-tbody');
    if (!tbody) return;

    tbody.innerHTML = '';
    const q = filter.toLowerCase().trim();
    const filtered = this.recentFiles.filter((f) => f.name.toLowerCase().includes(q));

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: #888; padding: 24px;">${filter ? `No files match "${escapeHtml(filter)}"` : 'No recent files yet'}</td></tr>`;
      return;
    }

    filtered.forEach((file) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div class="file-cell" title="Open ${escapeHtml(file.name)}">
            <span class="badge-icon ${file.type}">${file.type.toUpperCase().slice(0, 3)}</span>
            <span>${escapeHtml(file.name)}</span>
          </div>
        </td>
        <td style="color: #8c919d; text-transform: uppercase;">${file.type}</td>
        <td style="color: #8c919d;">${file.date}</td>
        <td style="text-align: right;">
          <button class="btn-subtle btn-open-recent" style="padding: 3px 8px; font-size: 11px;">Open</button>
        </td>
      `;

      tr.querySelector('.file-cell').addEventListener('click', () => {
        this.openRecent(file);
      });
      tr.querySelector('.btn-open-recent').addEventListener('click', (e) => {
        e.stopPropagation();
        this.openRecent(file);
      });

      tbody.appendChild(tr);
    });
  }

  async openRecent(file) {
    this.eventBus.emit('file:open-recent', file);
  }

  bindSearchFilter() {
    const input = document.getElementById('hub-filter-input');
    if (input) {
      input.addEventListener('input', (e) => {
        this.renderRecentTable(e.target.value);
      });
    }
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

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
