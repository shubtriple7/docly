/**
 * Docly Command Palette
 * Accessible, fast fuzzy search modal over commands, files, and settings (Ctrl+K).
 */

export class CommandPalette {
  constructor(commandRegistry, store = null, eventBus = null) {
    this.commandRegistry = commandRegistry;
    this.store = store;
    this.eventBus = eventBus;
    this.modal = null;
    this.input = null;
    this.resultsList = null;
    this.selectedIndex = 0;
    this.currentResults = [];
    this.isOpen = false;
  }

  setStoreAndBus(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
  }

  init() {
    this.createDom();
    this.bindEvents();
  }

  createDom() {
    if (document.getElementById('docly-command-palette')) {
      this.modal = document.getElementById('docly-command-palette');
      this.input = this.modal.querySelector('#palette-input');
      this.resultsList = this.modal.querySelector('#palette-results');
      return;
    }

    this.modal = document.createElement('div');
    this.modal.id = 'docly-command-palette';
    this.modal.setAttribute('role', 'dialog');
    this.modal.setAttribute('aria-modal', 'true');
    this.modal.setAttribute('aria-label', 'Command Palette');
    this.modal.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.55);
      backdrop-filter: blur(4px);
      z-index: 10000;
      display: none;
      align-items: flex-start;
      justify-content: center;
      padding-top: 80px;
    `;

    this.modal.innerHTML = `
      <div style="width: 580px; background: var(--sheet-bg, #23252a); border: 1px solid var(--ribbon-border, rgba(255,255,255,0.15)); border-radius: 8px; box-shadow: 0 20px 50px rgba(0,0,0,0.6); overflow: hidden; display: flex; flex-direction: column;">
        <div style="display: flex; align-items: center; padding: 12px 16px; border-bottom: 1px solid var(--ribbon-border, rgba(255,255,255,0.1)); gap: 10px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: var(--text-muted, #8c919d);">
            <circle cx="11" cy="11" r="8"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
          </svg>
          <input type="text" id="palette-input" placeholder="Type a command, file, or setting..." role="combobox" aria-expanded="true" aria-controls="palette-results" autocomplete="off" spellcheck="false" style="flex: 1; background: transparent; border: none; outline: none; color: var(--text-dark, #fff); font-size: 14px; font-family: inherit;">
          <span style="font-size: 11px; background: rgba(255,255,255,0.08); border: 1px solid var(--ribbon-border, rgba(255,255,255,0.1)); padding: 2px 6px; border-radius: 4px; color: var(--text-muted, #aaa);">ESC</span>
        </div>
        <div id="palette-results" role="listbox" style="max-height: 360px; overflow-y: auto; padding: 6px 0;"></div>
        <div style="padding: 8px 16px; background: rgba(0,0,0,0.15); border-top: 1px solid var(--ribbon-border, rgba(255,255,255,0.06)); display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--text-muted, #888);">
          <span>Use <kbd style="background: rgba(255,255,255,0.1); padding: 1px 4px; border-radius: 3px;">&uarr;</kbd> <kbd style="background: rgba(255,255,255,0.1); padding: 1px 4px; border-radius: 3px;">&darr;</kbd> to navigate</span>
          <span><kbd style="background: rgba(255,255,255,0.1); padding: 1px 4px; border-radius: 3px;">Enter</kbd> to select</span>
        </div>
      </div>
    `;

    document.body.appendChild(this.modal);
    this.input = this.modal.querySelector('#palette-input');
    this.resultsList = this.modal.querySelector('#palette-results');
  }

  bindEvents() {
    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        this.toggle();
      } else if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });

    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    this.input.addEventListener('input', () => {
      this.filter(this.input.value);
    });

    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.moveSelection(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.moveSelection(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        this.executeSelected();
      }
    });
  }

  open() {
    this.isOpen = true;
    this.modal.style.display = 'flex';
    this.input.value = '';
    this.filter('');
    setTimeout(() => this.input.focus(), 50);
  }

  close() {
    this.isOpen = false;
    this.modal.style.display = 'none';
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }

  getAllItems() {
    const items = [];

    // 1. All registered commands
    if (this.commandRegistry) {
      const allCmds = this.commandRegistry.getAllCommands ? this.commandRegistry.getAllCommands() : this.commandRegistry.getAll();
      for (const cmd of allCmds) {
        items.push({
          id: cmd.id,
          name: cmd.name,
          category: cmd.category || 'General',
          shortcut: cmd.shortcut || '',
          type: 'command',
          action: () => this.commandRegistry.execute(cmd.id)
        });
      }
    }

    // 2. Open documents / files
    if (this.store) {
      const docs = this.store.getState().documents || [];
      docs.forEach((doc) => {
        items.push({
          id: `file.tab-${doc.id}`,
          name: `Switch Tab: ${doc.title}`,
          category: 'Files',
          shortcut: '',
          type: 'file',
          action: () => {
            if (this.eventBus) this.eventBus.emit('tab:switch-requested', doc.id);
          }
        });
      });
    }

    // 3. Settings Items
    const settingsItems = [
      { id: 'settings.theme-light', name: 'Theme: ONLYOFFICE Classic Light', category: 'Settings', shortcut: '', action: () => this.applyTheme('theme-onlyoffice') },
      { id: 'settings.theme-midnight', name: 'Theme: Midnight Charcoal Dark', category: 'Settings', shortcut: '', action: () => this.applyTheme('theme-dark') },
      { id: 'settings.theme-sepia', name: 'Theme: Sepia Eye-Care', category: 'Settings', shortcut: '', action: () => this.applyTheme('theme-sepia') },
      { id: 'settings.theme-high-contrast', name: 'Theme: High Contrast (WCAG AAA)', category: 'Settings', shortcut: '', action: () => this.applyTheme('theme-high-contrast') },
      { id: 'settings.autosave-10', name: 'Autosave: 10 Seconds', category: 'Settings', shortcut: '', action: () => this.applyAutosave(10) },
      { id: 'settings.autosave-30', name: 'Autosave: 30 Seconds (Default)', category: 'Settings', shortcut: '', action: () => this.applyAutosave(30) },
      { id: 'settings.autosave-60', name: 'Autosave: 60 Seconds', category: 'Settings', shortcut: '', action: () => this.applyAutosave(60) },
      { id: 'settings.autosave-off', name: 'Autosave: Disabled', category: 'Settings', shortcut: '', action: () => this.applyAutosave(0) },
      { id: 'settings.font-arimo', name: 'Default Font: Arimo (Arial match)', category: 'Settings', shortcut: '', action: () => this.applyFont('Arimo') },
      { id: 'settings.font-carlito', name: 'Default Font: Carlito (Calibri match)', category: 'Settings', shortcut: '', action: () => this.applyFont('Carlito') },
      { id: 'settings.font-tinos', name: 'Default Font: Tinos (Times match)', category: 'Settings', shortcut: '', action: () => this.applyFont('Tinos') },
      { id: 'settings.font-cousine', name: 'Default Font: Cousine (Courier match)', category: 'Settings', shortcut: '', action: () => this.applyFont('Cousine') },
      { id: 'settings.font-inter', name: 'Default Font: Inter (UI Modern)', category: 'Settings', shortcut: '', action: () => this.applyFont('Inter') },
      { id: 'settings.ai-drawer', name: 'AI Assistant: Open Ollama Chat', category: 'AI', shortcut: 'ctrl+shift+a', action: () => { if (this.eventBus) this.eventBus.emit('ai:toggle-drawer'); } },
      { id: 'help.shortcuts', name: 'Keyboard Shortcuts Reference Screen', category: 'Help', shortcut: 'ctrl+/', action: () => { if (this.eventBus) this.eventBus.emit('shortcuts:open'); } },
      { id: 'help.about', name: 'About Docly Desktop Editors', category: 'Help', shortcut: '', action: () => { if (this.eventBus) this.eventBus.emit('about:open'); } }
    ];

    settingsItems.forEach((si) => items.push({ ...si, type: 'setting' }));

    return items;
  }

  applyTheme(themeClass) {
    if (this.eventBus) this.eventBus.emit('theme:set', themeClass);
  }

  applyAutosave(seconds) {
    if (this.eventBus) this.eventBus.emit('settings:autosave-changed', seconds);
  }

  applyFont(fontName) {
    if (this.eventBus) this.eventBus.emit('settings:font-changed', fontName);
  }

  fuzzyMatch(text, query) {
    if (!query) return { match: true, score: 0 };
    text = text.toLowerCase();
    query = query.toLowerCase().trim();

    // Direct substring match
    const subIdx = text.indexOf(query);
    if (subIdx !== -1) {
      return { match: true, score: 100 - subIdx };
    }

    // Acronym match (e.g. "nd" matches "New Document")
    const words = text.split(/[\s:.-]+/);
    const acronym = words.map((w) => w[0]).join('');
    if (acronym.startsWith(query)) {
      return { match: true, score: 80 };
    }

    // Sequential character match
    let qIdx = 0;
    let score = 0;
    for (let i = 0; i < text.length && qIdx < query.length; i++) {
      if (text[i] === query[qIdx]) {
        score += 10;
        qIdx++;
      }
    }

    if (qIdx === query.length) {
      return { match: true, score };
    }

    return { match: false, score: 0 };
  }

  filter(query) {
    const all = this.getAllItems();
    if (!query || query.trim() === '') {
      this.currentResults = all.slice(0, 30);
    } else {
      const scored = [];
      for (const item of all) {
        const fullText = `${item.category} ${item.name} ${item.shortcut || ''}`;
        const matchRes = this.fuzzyMatch(fullText, query);
        if (matchRes.match) {
          scored.push({ item, score: matchRes.score });
        }
      }
      scored.sort((a, b) => b.score - a.score);
      this.currentResults = scored.map((s) => s.item);
    }

    this.selectedIndex = 0;
    this.renderResults();
  }

  renderResults() {
    this.resultsList.innerHTML = '';
    if (this.currentResults.length === 0) {
      this.resultsList.innerHTML = `
        <div style="padding: 20px; text-align: center; color: var(--text-muted, #888); font-size: 13px;">No matching commands, files or settings</div>
      `;
      return;
    }

    this.currentResults.forEach((item, idx) => {
      const el = document.createElement('div');
      el.id = `palette-item-${idx}`;
      el.setAttribute('role', 'option');
      el.setAttribute('aria-selected', idx === this.selectedIndex ? 'true' : 'false');
      el.style.cssText = `
        padding: 9px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        color: var(--text-dark, #ddd);
        background: ${idx === this.selectedIndex ? 'rgba(68, 105, 149, 0.35)' : 'transparent'};
        border-left: 3px solid ${idx === this.selectedIndex ? 'var(--accent-doc, #446995)' : 'transparent'};
      `;

      el.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px; overflow: hidden;">
          <span style="font-size: 10px; font-weight: 600; color: var(--text-muted, #8c919d); text-transform: uppercase; background: rgba(255,255,255,0.06); padding: 2px 6px; border-radius: 3px; min-width: 55px; text-align: center;">${item.category}</span>
          <span style="font-size: 13px; font-weight: 500; white-space: nowrap; text-overflow: ellipsis; overflow: hidden;">${item.name}</span>
        </div>
        ${item.shortcut ? `<span style="font-size: 11px; color: var(--text-muted, #aaa); background: rgba(0,0,0,0.3); border: 1px solid var(--ribbon-border, rgba(255,255,255,0.1)); padding: 2px 6px; border-radius: 4px; font-family: var(--font-mono, monospace);">${item.shortcut.toUpperCase()}</span>` : ''}
      `;

      el.addEventListener('mouseenter', () => {
        this.selectedIndex = idx;
        this.updateSelectionStyles();
      });

      el.addEventListener('click', () => {
        this.executeSelected();
      });

      this.resultsList.appendChild(el);
    });
  }

  moveSelection(delta) {
    if (this.currentResults.length === 0) return;
    this.selectedIndex = (this.selectedIndex + delta + this.currentResults.length) % this.currentResults.length;
    this.updateSelectionStyles();
    const activeEl = this.resultsList.children[this.selectedIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }

  updateSelectionStyles() {
    Array.from(this.resultsList.children).forEach((child, i) => {
      const isSel = i === this.selectedIndex;
      child.style.background = isSel ? 'rgba(68, 105, 149, 0.35)' : 'transparent';
      child.style.borderLeftColor = isSel ? 'var(--accent-doc, #446995)' : 'transparent';
      child.setAttribute('aria-selected', isSel ? 'true' : 'false');
    });
  }

  executeSelected() {
    const selected = this.currentResults[this.selectedIndex];
    if (selected) {
      this.close();
      if (typeof selected.action === 'function') {
        selected.action();
      } else if (selected.id) {
        this.commandRegistry.execute(selected.id);
      }
    }
  }
}
