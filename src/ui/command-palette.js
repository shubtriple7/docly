/**
 * Docly Command Palette
 * Accessible, fast fuzzy command search modal triggered with Ctrl+K.
 */

export class CommandPalette {
  constructor(commandRegistry) {
    this.commandRegistry = commandRegistry;
    this.modal = null;
    this.input = null;
    this.resultsList = null;
    this.selectedIndex = 0;
    this.currentResults = [];
    this.isOpen = false;
  }

  init() {
    this.createDom();
    this.bindEvents();
  }

  createDom() {
    this.modal = document.createElement('div');
    this.modal.id = 'docly-command-palette';
    this.modal.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.5);
      backdrop-filter: blur(2px);
      z-index: 9999;
      display: none;
      align-items: flex-start;
      justify-content: center;
      padding-top: 100px;
    `;

    this.modal.innerHTML = `
      <div style="width: 540px; background: #23252a; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; box-shadow: 0 16px 40px rgba(0,0,0,0.5); overflow: hidden; display: flex; flex-direction: column;">
        <div style="display: flex; align-items: center; padding: 12px 16px; border-bottom: 1px solid rgba(255,255,255,0.08); gap: 10px;">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#8c919d" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input type="text" id="palette-input" placeholder="Type a command or search..." style="flex: 1; background: transparent; border: none; outline: none; color: #fff; font-size: 14px;">
          <span style="font-size: 11px; background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px; color: #aaa;">ESC to exit</span>
        </div>
        <div id="palette-results" style="max-height: 320px; overflow-y: auto; padding: 6px 0;"></div>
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

  filter(query) {
    this.currentResults = this.commandRegistry.search(query);
    this.selectedIndex = 0;
    this.renderResults();
  }

  renderResults() {
    this.resultsList.innerHTML = '';
    if (this.currentResults.length === 0) {
      this.resultsList.innerHTML = `
        <div style="padding: 16px; text-align: center; color: #888; font-size: 12px;">No matching commands found</div>
      `;
      return;
    }

    this.currentResults.forEach((cmd, idx) => {
      const item = document.createElement('div');
      item.style.cssText = `
        padding: 8px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        color: #ddd;
        background: ${idx === this.selectedIndex ? 'rgba(68, 105, 149, 0.3)' : 'transparent'};
      `;

      item.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px;">
          <span style="font-size: 11px; color: #8c919d; text-transform: uppercase;">[${cmd.category}]</span>
          <span style="font-size: 13px; font-weight: 500;">${cmd.name}</span>
        </div>
        ${cmd.shortcut ? `<span style="font-size: 11px; color: #888; background: rgba(0,0,0,0.3); padding: 2px 6px; border-radius: 4px;">${cmd.shortcut}</span>` : ''}
      `;

      item.addEventListener('mouseenter', () => {
        this.selectedIndex = idx;
        this.updateSelectionStyles();
      });

      item.addEventListener('click', () => {
        this.executeSelected();
      });

      this.resultsList.appendChild(item);
    });
  }

  moveSelection(delta) {
    if (this.currentResults.length === 0) return;
    this.selectedIndex =
      (this.selectedIndex + delta + this.currentResults.length) % this.currentResults.length;
    this.updateSelectionStyles();
  }

  updateSelectionStyles() {
    Array.from(this.resultsList.children).forEach((child, i) => {
      child.style.background = i === this.selectedIndex ? 'rgba(68, 105, 149, 0.3)' : 'transparent';
    });
  }

  executeSelected() {
    const selected = this.currentResults[this.selectedIndex];
    if (selected) {
      this.close();
      this.commandRegistry.execute(selected.id);
    }
  }
}
