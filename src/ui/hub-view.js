/**
 * Docly Hub View
 * The ONLYOFFICE Desktop Start Hub with Recent Files table, search filter and quick creation cards.
 */

export class HubView {
  constructor(store, eventBus, tabManager) {
    this.store = store;
    this.eventBus = eventBus;
    this.tabManager = tabManager;
    this.recentFiles = [
      {
        name: 'Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf',
        type: 'pdf',
        date: 'Today, 01:30',
        path: 'C:/Users/gamin/Downloads/Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf'
      },
      {
        name: 'Annual_Financial_Budget_2026.xlsx',
        type: 'xlsx',
        date: 'Yesterday, 18:20',
        path: 'Annual_Financial_Budget_2026.xlsx'
      },
      {
        name: 'Engineering_Design_Sprint_Proposal.docx',
        type: 'docx',
        date: 'Nov 22, 2026',
        path: 'Engineering_Design_Sprint_Proposal.docx'
      }
    ];
  }

  init() {
    this.bindCreateCards();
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

  renderRecentTable(filter = '') {
    const tbody = document.getElementById('hub-recent-tbody');
    if (!tbody) return;

    tbody.innerHTML = '';
    const q = filter.toLowerCase().trim();
    const filtered = this.recentFiles.filter((f) => f.name.toLowerCase().includes(q));

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="4" style="text-align: center; color: #888; padding: 24px;">No files found matching "${escapeHtml(filter)}"</td></tr>`;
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
    if (!dropZone) return;

    dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = '#2563eb';
      dropZone.style.background = 'rgba(37, 99, 235, 0.08)';
    });

    dropZone.addEventListener('dragleave', () => {
      dropZone.style.borderColor = 'rgba(255, 255, 255, 0.14)';
      dropZone.style.background = 'transparent';
    });

    dropZone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropZone.style.borderColor = 'rgba(255, 255, 255, 0.14)';
      dropZone.style.background = 'transparent';

      const files = e.dataTransfer.files;
      if (files && files.length > 0) {
        this.eventBus.emit('file:dropped', files[0]);
      }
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
