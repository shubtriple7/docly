/**
 * Docly Keyboard Shortcuts Reference Modal
 * Accessible, searchable modal displaying all application keybindings (Ctrl+/ or F1).
 */

export class ShortcutsModal {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.modal = null;
    this.searchInput = null;
    this.container = null;
    this.isOpen = false;

    this.shortcuts = [
      {
        category: 'File & Window',
        items: [
          { key: 'Ctrl+N', desc: 'New Word Document (DOCX)' },
          { key: 'Ctrl+Shift+N', desc: 'New Spreadsheet (XLSX)' },
          { key: 'Ctrl+O', desc: 'Open Document File...' },
          { key: 'Ctrl+S', desc: 'Save Active Document' },
          { key: 'Ctrl+W', desc: 'Close Current Document Tab' },
          { key: 'Ctrl+K', desc: 'Open Command Palette' },
          { key: 'Ctrl+,', desc: 'Open Application Preferences' },
          { key: 'Ctrl+/  or  F1', desc: 'Keyboard Shortcuts Reference' },
          { key: 'F11', desc: 'Toggle Fullscreen Mode' }
        ]
      },
      {
        category: 'Navigation & Zoom',
        items: [
          { key: 'Ctrl+F', desc: 'Find and Replace in Document' },
          { key: 'Ctrl+G', desc: 'Jump to Specific Page' },
          { key: 'Ctrl + / Ctrl =', desc: 'Zoom In Viewport' },
          { key: 'Ctrl -', desc: 'Zoom Out Viewport' },
          { key: 'Ctrl+0', desc: 'Fit Document to Page Width' },
          { key: 'Ctrl+1', desc: 'Reset Zoom to 100% (Actual Size)' },
          { key: 'PageUp / PageDown', desc: 'Navigate to Previous / Next Page' },
          { key: 'Home / End', desc: 'Jump to First / Last Page' }
        ]
      },
      {
        category: 'Editing & Annotations',
        items: [
          { key: 'Ctrl+Z', desc: 'Undo Last Action' },
          { key: 'Ctrl+Y', desc: 'Redo Action' },
          { key: 'Ctrl+H', desc: 'Add Semantic Highlight to Selection' },
          { key: 'Ctrl+M', desc: 'Insert Sticky Note on Page' },
          { key: 'Ctrl+Shift+S', desc: 'Add Signature to Page' },
          { key: 'Ctrl+Shift+O', desc: 'Run Offline OCR Engine' }
        ]
      },
      {
        category: 'Study Mode & Local AI',
        items: [
          { key: 'Ctrl+Shift+A', desc: 'Toggle Ollama AI Assistant Drawer' },
          { key: 'Ctrl+Shift+R', desc: 'Open Revision Notes & Highlights Panel' },
          { key: 'Ctrl+Shift+Q', desc: 'Generate Practice Quiz (4-Choice)' },
          { key: 'Ctrl+Shift+P', desc: 'Open Past-Paper Exam Analyzer' },
          { key: 'Ctrl+Shift+F', desc: 'Start SM-2 Spaced Flashcard Review' }
        ]
      }
    ];
  }

  init() {
    this.modal = document.getElementById('keyboard-shortcuts-modal');
    if (!this.modal) return;

    this.searchInput = this.modal.querySelector('#shortcuts-search-input');
    this.container = this.modal.querySelector('#shortcuts-table-container');

    this.bindEvents();
    this.render();
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey && e.key === '/') || e.key === 'F1') {
        e.preventDefault();
        this.toggle();
      } else if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });

    if (this.eventBus) {
      this.eventBus.on('shortcuts:open', () => this.open());
      this.eventBus.on('shortcuts:close', () => this.close());
    }

    this.modal.querySelector('#shortcuts-modal-close')?.addEventListener('click', () => {
      this.close();
    });

    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    this.searchInput?.addEventListener('input', () => {
      this.render(this.searchInput.value);
    });
  }

  open() {
    this.isOpen = true;
    this.modal.style.display = 'flex';
    if (this.searchInput) {
      this.searchInput.value = '';
      this.render('');
      setTimeout(() => this.searchInput.focus(), 50);
    }
  }

  close() {
    this.isOpen = false;
    this.modal.style.display = 'none';
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  render(filter = '') {
    if (!this.container) return;
    this.container.innerHTML = '';
    const q = (filter || '').toLowerCase().trim();

    let totalMatched = 0;
    this.shortcuts.forEach((sec) => {
      const matchedItems = sec.items.filter((it) => {
        if (!q) return true;
        return it.key.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q);
      });

      if (matchedItems.length === 0) return;
      totalMatched += matchedItems.length;

      const secEl = document.createElement('div');
      secEl.style.marginBottom = '20px';

      const titleEl = document.createElement('h4');
      titleEl.style.cssText = `
        font-size: 12px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        color: var(--accent-doc, #446995);
        margin: 0 0 10px 0;
        padding-bottom: 4px;
        border-bottom: 1px solid var(--ribbon-border, rgba(255,255,255,0.08));
      `;
      titleEl.textContent = sec.category;
      secEl.appendChild(titleEl);

      const tableEl = document.createElement('div');
      tableEl.style.cssText = 'display: flex; flex-direction: column; gap: 6px;';

      matchedItems.forEach((it) => {
        const row = document.createElement('div');
        row.style.cssText = `
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 10px;
          border-radius: 4px;
          background: rgba(0,0,0,0.1);
        `;
        row.innerHTML = `
          <span style="font-size: 13px; color: var(--text-dark, #eee);">${it.desc}</span>
          <kbd style="font-family: var(--font-mono, monospace); font-size: 11px; font-weight: 600; background: var(--sheet-bg); border: 1px solid var(--ribbon-border); color: var(--text-dark); padding: 3px 7px; border-radius: 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.2);">${it.key}</kbd>
        `;
        tableEl.appendChild(row);
      });

      secEl.appendChild(tableEl);
      this.container.appendChild(secEl);
    });

    if (totalMatched === 0) {
      this.container.innerHTML = `
        <div style="padding: 30px; text-align: center; color: var(--text-muted, #888); font-size: 13px;">No keyboard shortcuts matching "${filter}"</div>
      `;
    }
  }
}
