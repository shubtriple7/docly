/**
 * Docly Settings Dialog & Configuration Manager
 * Manages preferences for themes, autosave interval, default fonts, and local AI provider.
 */

export class SettingsDialog {
  constructor(store, eventBus, sessionManager = null) {
    this.store = store;
    this.eventBus = eventBus;
    this.sessionManager = sessionManager;
    this.settings = {
      theme: 'theme-onlyoffice',
      autosaveInterval: 30,
      defaultFont: 'Arimo',
      aiEndpoint: 'http://127.0.0.1:11434',
      aiModel: 'llama3.2',
      renderQuality: 'high'
    };
  }

  setSessionManager(sessionManager) {
    this.sessionManager = sessionManager;
  }

  async init() {
    await this.loadSettings();
    this.bindEvents();
    this.applySettings();
  }

  async loadSettings() {
    let saved = null;
    if (window.electronAPI && window.electronAPI.getSettings) {
      saved = await window.electronAPI.getSettings();
    }
    if (!saved) {
      try {
        const raw = localStorage.getItem('docly_app_settings');
        if (raw) saved = JSON.parse(raw);
      } catch {}
    }

    if (saved) {
      this.settings = { ...this.settings, ...saved };
    }
  }

  async saveSettings() {
    if (window.electronAPI && window.electronAPI.saveSettings) {
      await window.electronAPI.saveSettings(this.settings);
    }
    try {
      localStorage.setItem('docly_app_settings', JSON.stringify(this.settings));
    } catch {}
  }

  applySettings() {
    // 1. Theme
    this.applyTheme(this.settings.theme);

    // 2. Autosave interval
    if (this.sessionManager) {
      this.sessionManager.setAutosaveInterval(this.settings.autosaveInterval);
    }
    if (this.eventBus) {
      this.eventBus.emit('settings:autosave-changed', this.settings.autosaveInterval);
    }

    // 3. Default Font
    if (this.eventBus) {
      this.eventBus.emit('settings:font-changed', this.settings.defaultFont);
    }

    // 4. Local AI
    if (this.eventBus) {
      this.eventBus.emit('ai:settings-updated', {
        endpoint: this.settings.aiEndpoint,
        model: this.settings.aiModel
      });
    }

    // 5. Update UI Controls
    this.syncControls();
  }

  applyTheme(themeName) {
    this.settings.theme = themeName;
    document.body.classList.remove('theme-onlyoffice', 'theme-dark', 'theme-midnight', 'theme-sepia', 'theme-high-contrast');
    document.body.classList.add(themeName);

    // Sync dark mode toggle button in ribbon view if exists
    const isDark = themeName === 'theme-dark' || themeName === 'theme-midnight' || themeName === 'theme-high-contrast';
    const darkBtn = document.getElementById('btn-view-darkmode');
    if (darkBtn) darkBtn.classList.toggle('active', isDark);

    if (this.eventBus) {
      this.eventBus.emit('theme:changed', themeName);
    }
  }

  syncControls() {
    const themeSelect = document.getElementById('pref-theme-select');
    if (themeSelect) themeSelect.value = this.settings.theme;

    const autosaveSelect = document.getElementById('pref-autosave-interval');
    if (autosaveSelect) autosaveSelect.value = String(this.settings.autosaveInterval);

    const fontSelect = document.getElementById('pref-default-font');
    if (fontSelect) fontSelect.value = this.settings.defaultFont;

    const aiEndpoint = document.getElementById('pref-ai-endpoint');
    if (aiEndpoint) aiEndpoint.value = this.settings.aiEndpoint;

    const aiModel = document.getElementById('pref-ai-model-select');
    if (aiModel) aiModel.value = this.settings.aiModel;

    const qualitySelect = document.getElementById('pref-render-quality');
    if (qualitySelect) qualitySelect.value = this.settings.renderQuality;
  }

  bindEvents() {
    // Theme select
    document.getElementById('pref-theme-select')?.addEventListener('change', (e) => {
      this.applyTheme(e.target.value);
      this.saveSettings();
    });

    // Autosave interval
    document.getElementById('pref-autosave-interval')?.addEventListener('change', (e) => {
      this.settings.autosaveInterval = parseInt(e.target.value, 10);
      if (this.sessionManager) {
        this.sessionManager.setAutosaveInterval(this.settings.autosaveInterval);
      }
      this.saveSettings();
    });

    // Default font
    document.getElementById('pref-default-font')?.addEventListener('change', (e) => {
      this.settings.defaultFont = e.target.value;
      if (this.eventBus) this.eventBus.emit('settings:font-changed', e.target.value);
      this.saveSettings();
    });

    // AI Endpoint
    document.getElementById('pref-ai-endpoint')?.addEventListener('change', (e) => {
      this.settings.aiEndpoint = e.target.value.trim();
      this.saveSettings();
      if (this.eventBus) {
        this.eventBus.emit('ai:settings-updated', {
          endpoint: this.settings.aiEndpoint,
          model: this.settings.aiModel
        });
      }
    });

    // AI Model
    document.getElementById('pref-ai-model-select')?.addEventListener('change', (e) => {
      this.settings.aiModel = e.target.value;
      this.saveSettings();
      if (this.eventBus) {
        this.eventBus.emit('ai:settings-updated', {
          endpoint: this.settings.aiEndpoint,
          model: this.settings.aiModel
        });
      }
    });

    // Render quality
    document.getElementById('pref-render-quality')?.addEventListener('change', (e) => {
      this.settings.renderQuality = e.target.value;
      this.store.setState({ renderQuality: e.target.value });
      if (this.eventBus) this.eventBus.emit('render-quality:changed', e.target.value);
      this.saveSettings();
    });

    // Event bus hooks
    if (this.eventBus) {
      this.eventBus.on('theme:set', (theme) => {
        this.applyTheme(theme);
        this.syncControls();
        this.saveSettings();
      });

      this.eventBus.on('settings:autosave-changed', (sec) => {
        this.settings.autosaveInterval = sec;
        if (this.sessionManager) this.sessionManager.setAutosaveInterval(sec);
        this.syncControls();
        this.saveSettings();
      });

      this.eventBus.on('settings:font-changed', (font) => {
        this.settings.defaultFont = font;
        this.syncControls();
        this.saveSettings();
      });
    }

    // Buttons
    document.getElementById('titlebar-settings-btn')?.addEventListener('click', () => {
      this.open();
    });

    document.getElementById('hub-settings-btn')?.addEventListener('click', () => {
      this.open();
    });

    window.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        this.open();
      }
    });
  }

  open() {
    // If in editor view, open File -> Settings tab
    const fileTabBtn = document.getElementById('tab-btn-file');
    const settingsSubTab = document.getElementById('btn-file-tab-settings');
    if (fileTabBtn && settingsSubTab) {
      fileTabBtn.click();
      settingsSubTab.click();
    }
  }

  close() {
    const fileOverlay = document.getElementById('file-menu-overlay');
    if (fileOverlay) fileOverlay.classList.remove('open');
  }
}
