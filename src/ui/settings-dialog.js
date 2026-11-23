/**
 * Docly Settings Dialog
 * Preferences dialog for UI themes, canvas modes, autosave intervals and AI keys.
 */

export class SettingsDialog {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.dialog = null;
  }

  init() {
    this.dialog = document.getElementById('settings-dialog-overlay');
    this.bindEvents();
  }

  bindEvents() {
    document.getElementById('titlebar-settings-btn')?.addEventListener('click', () => {
      this.open();
    });

    document.getElementById('hub-settings-btn')?.addEventListener('click', () => {
      this.open();
    });

    document.getElementById('settings-close-btn')?.addEventListener('click', () => {
      this.close();
    });

    // Dark Mode Canvas Toggle
    document.getElementById('btn-view-darkmode')?.addEventListener('click', () => {
      this.toggleDarkModeCanvas();
    });

    // Render Quality Dropdown
    const qualitySelect = document.getElementById('pref-render-quality');
    if (qualitySelect) {
      qualitySelect.addEventListener('change', (e) => {
        const quality = e.target.value;
        this.store.setState({ renderQuality: quality });
        this.eventBus.emit('render-quality:changed', quality);
      });
    }
  }

  open() {
    if (this.dialog) {
      this.dialog.classList.remove('hidden');
    }
  }

  close() {
    if (this.dialog) {
      this.dialog.classList.add('hidden');
    }
  }

  toggleDarkModeCanvas() {
    const isDark = !this.store.getState().isDarkModeCanvas;
    this.store.setState({ isDarkModeCanvas: isDark });

    const btn = document.getElementById('btn-view-darkmode');
    if (btn) {
      btn.classList.toggle('active', isDark);
    }

    document.querySelectorAll('.a4-page-sheet').forEach((sheet) => {
      sheet.classList.toggle('theme-dark', isDark);
    });

    this.eventBus.emit('theme:canvas-dark', isDark);
  }
}
