/**
 * Docly — ONLYOFFICE Desktop Editors Engine (Modular ES Architecture)
 * Central Application Coordinator
 */

import { globalStore } from './core/store.js';
import { globalEventBus } from './core/event-bus.js';
import { globalCommandRegistry } from './core/command-registry.js';
import { TabManager } from './core/tab-manager.js';
import { ZoomController } from './viewer/zoom-controller.js';
import { ThumbnailDrawer } from './viewer/thumbnail-drawer.js';
import { PdfViewer } from './viewer/pdf-viewer.js';
import { TextEngine } from './pdf-editor/text-engine.js';
import { PdfExporter } from './exporter/pdf-exporter.js';
import { StudyManager } from './study/study-manager.js';
import { AiRouter } from './ai/ai-router.js';
import { ToastManager } from './ui/toast-manager.js';
import { CommandPalette } from './ui/command-palette.js';
import { SpreadsheetGrid } from './ui/spreadsheet-grid.js';
import { RibbonBar } from './ui/ribbon-bar.js';
import { HubView } from './ui/hub-view.js';
import { SettingsDialog } from './ui/settings-dialog.js';
import { FindReplaceController } from './pdf-editor/find-replace.js';

export class DoclyApp {
  constructor() {
    this.store = globalStore;
    this.eventBus = globalEventBus;
    this.commands = globalCommandRegistry;

    // Subsystems
    this.toasts = new ToastManager(this.eventBus);
    this.tabManager = new TabManager(this.store, this.eventBus);
    this.zoom = new ZoomController(this.store, this.eventBus);
    this.thumbnails = new ThumbnailDrawer(this.eventBus);
    this.textEngine = new TextEngine(this.store, this.eventBus);
    this.findReplace = new FindReplaceController(this.textEngine, this.store, this.toasts);
    this.pdfViewer = new PdfViewer(this.store, this.eventBus, this.thumbnails, this.textEngine);
    this.exporter = new PdfExporter(this.store, this.eventBus);
    this.study = new StudyManager(this.store, this.eventBus);
    this.ai = new AiRouter(this.eventBus);
    this.palette = new CommandPalette(this.commands);
    this.ribbon = new RibbonBar(this.store, this.eventBus, this.commands);
    this.hub = new HubView(this.store, this.eventBus, this.tabManager);
    this.settings = new SettingsDialog(this.store, this.eventBus);
    this.sheetGrid = null;
  }

  // Compatibility getter/setters for legacy scripts
  get openDocuments() {
    return this.store.getState().documents;
  }
  get activeDocId() {
    return this.store.getState().activeDocId;
  }
  get currentView() {
    return this.store.getState().currentView;
  }
  get zoomLevel() {
    return this.store.getState().zoomLevel;
  }

  init() {
    console.log('Docly Modular Engine initializing...');

    // 1. Initialize Core UI components
    const tabsBar = document.getElementById('document-tabs-bar');
    this.tabManager.init(tabsBar);
    this.palette.init();
    this.ribbon.init();
    this.hub.init();
    this.settings.init();
    this.zoom.init();

    // 2. Initialize Viewer Containers
    const pdfMount = document.getElementById('pdf-pages-mount');
    this.pdfViewer.init(pdfMount);

    const thumbsList = document.getElementById('editor-thumbnails-list');
    this.thumbnails.init(thumbsList);

    const sheetMount = document.getElementById('sheet-grid-mount');
    if (sheetMount) {
      this.sheetGrid = new SpreadsheetGrid(sheetMount);
      this.sheetGrid.init();
    }

    this.findReplace.init();

    // 3. Register Core Commands
    this.registerCoreCommands();

    // 4. Bind Global DOM Events
    this.bindGlobalEvents();

    // 5. Subscribe to State Changes
    this.store.subscribe((state, action) => {
      this.onStateChanged(state, action);
    });

    console.log('Docly Modular Engine initialized successfully.');
  }

  registerCoreCommands() {
    this.commands.register('file.new-doc', {
      name: 'New Document (DOCX)',
      category: 'File',
      shortcut: 'ctrl+n',
      run: () => {
        this.tabManager.createDocument('docx');
        this.showEditor();
      }
    });

    this.commands.register('file.open', {
      name: 'Open File...',
      category: 'File',
      shortcut: 'ctrl+o',
      run: () => this.openFileDialogPrompt()
    });

    this.commands.register('file.save', {
      name: 'Save Document',
      category: 'File',
      shortcut: 'ctrl+s',
      run: () => {
        const active = this.getActiveDocument();
        if (active) {
          this.toasts.show(`Saved ${active.title}`, 'success');
        }
      }
    });

    this.commands.register('edit.undo', {
      name: 'Undo',
      category: 'Edit',
      shortcut: 'ctrl+z',
      run: () => {
        const success = this.store.undo();
        if (success) this.toasts.show('Undo', 'info', 1500);
      }
    });

    this.commands.register('edit.redo', {
      name: 'Redo',
      category: 'Edit',
      shortcut: 'ctrl+y',
      run: () => {
        const success = this.store.redo();
        if (success) this.toasts.show('Redo', 'info', 1500);
      }
    });

    this.commands.register('edit.find', {
      name: 'Find Text',
      category: 'Edit',
      shortcut: 'ctrl+f',
      run: () => {
        const navSearchBtn = document.querySelector('.nav-icon-btn[data-drawer="search"]');
        if (navSearchBtn) navSearchBtn.click();
        const input = document.getElementById('editor-find-input');
        if (input) {
          input.focus();
          input.select();
        }
      }
    });

    this.commands.register('edit.replace', {
      name: 'Find and Replace',
      category: 'Edit',
      shortcut: 'ctrl+h',
      run: () => {
        const navSearchBtn = document.querySelector('.nav-icon-btn[data-drawer="search"]');
        if (navSearchBtn) navSearchBtn.click();
        const input = document.getElementById('editor-find-input');
        if (input) {
          input.focus();
          input.select();
        }
      }
    });

    this.commands.register('view.zoom-in', {
      name: 'Zoom In',
      category: 'View',
      shortcut: 'ctrl+=',
      run: () => this.zoom.zoomIn()
    });

    this.commands.register('view.zoom-out', {
      name: 'Zoom Out',
      category: 'View',
      shortcut: 'ctrl+-',
      run: () => this.zoom.zoomOut()
    });

    this.commands.register('view.zoom-fit-width', {
      name: 'Zoom: Fit Width',
      category: 'View',
      run: () => this.zoom.fitWidth(document.getElementById('editor-stage'))
    });

    this.commands.register('view.zoom-fit-page', {
      name: 'Zoom: Fit Page',
      category: 'View',
      run: () => this.zoom.fitPage(document.getElementById('editor-stage'))
    });

    this.commands.register('view.zoom-100', {
      name: 'Zoom: 100%',
      category: 'View',
      shortcut: 'ctrl+0',
      run: () => this.zoom.resetZoom()
    });
  }

  bindGlobalEvents() {
    // Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      this.commands.handleKeyEvent(e);
    });

    // Back to Hub Button
    document.getElementById('btn-back-to-hub')?.addEventListener('click', () => {
      this.showHub();
    });

    // New Tab Button
    document.getElementById('btn-new-tab')?.addEventListener('click', () => {
      this.tabManager.createDocument('docx');
      this.showEditor();
    });

    // Titlebar Quick Access Buttons
    document.getElementById('qa-save-btn')?.addEventListener('click', () => {
      this.commands.execute('file.save');
    });
    document.getElementById('qa-undo-btn')?.addEventListener('click', () => {
      this.commands.execute('edit.undo');
    });
    document.getElementById('qa-redo-btn')?.addEventListener('click', () => {
      this.commands.execute('edit.redo');
    });

    // Open File Buttons
    const triggerOpenFile = (e) => {
      e?.preventDefault();
      this.openFileDialogPrompt();
    };
    document.getElementById('hub-open-file-btn')?.addEventListener('click', triggerOpenFile);
    document.getElementById('hub-browse-btn')?.addEventListener('click', triggerOpenFile);

    // Hidden file input change listener
    const hiddenInput = document.getElementById('hidden-file-input');
    if (hiddenInput) {
      hiddenInput.addEventListener('change', (e) => {
        const file = e.target.files && e.target.files[0];
        if (file) this.openFileFromDisk(file);
      });
    }

    // Zoom Presets in View Ribbon Pane
    document.getElementById('btn-zoom-fitw')?.addEventListener('click', () => {
      this.commands.execute('view.zoom-fit-width');
    });
    document.getElementById('btn-zoom-fitp')?.addEventListener('click', () => {
      this.commands.execute('view.zoom-fit-page');
    });
    document.getElementById('btn-zoom-100')?.addEventListener('click', () => {
      this.commands.execute('view.zoom-100');
    });

    // Zoom Slider in Statusbar
    document.getElementById('status-zoom-slider')?.addEventListener('input', (e) => {
      this.zoom.setZoom(parseFloat(e.target.value));
    });

    // Export PDF Button
    document.getElementById('btn-export-pdf')?.addEventListener('click', async () => {
      const doc = this.getActiveDocument();
      if (!doc || doc.type !== 'pdf' || !doc.pdfBytes) {
        this.toasts.show('No active PDF to export.', 'warning');
        return;
      }
      try {
        this.toasts.show('Exporting PDF...', 'info', 2000);
        await this.exporter.exportDocument(doc.pdfBytes, doc.edits || {}, `edited_${doc.title}`);
        this.toasts.show('PDF exported successfully!', 'success');
      } catch (err) {
        console.error('Export failed:', err);
        this.toasts.show(`Export failed: ${err.message}`, 'error');
      }
    });

    // Event Bus Listeners
    this.eventBus.on('view:changed', (view) => {
      if (view === 'hub') this.showHub();
      else this.showEditor();
    });

    this.eventBus.on('doc:switched', (doc) => {
      this.onDocumentSwitched(doc);
    });

    this.eventBus.on('file:dropped', (file) => {
      this.openFileFromDisk(file);
    });

    this.eventBus.on('file:open-recent', async (fileInfo) => {
      if (
        fileInfo.path &&
        window.electronAPI &&
        typeof window.electronAPI.readFile === 'function'
      ) {
        try {
          const res = await window.electronAPI.readFile(fileInfo.path);
          if (res && res.bytes) {
            await this.openFileFromBytes(fileInfo.name, new Uint8Array(res.bytes));
            return;
          }
        } catch {
          // ignore
        }
      }
      this.tabManager.createDocument(fileInfo.type, fileInfo.name);
      this.showEditor();
    });

    this.eventBus.on('page:jump', (pageNum) => {
      this.pdfViewer.scrollToPage(pageNum);
    });
  }

  onDocumentSwitched(doc) {
    if (!doc) return;

    // Toggle stage containers
    const docxContainer = document.getElementById('docx-container');
    const pdfContainer = document.getElementById('pdf-container');
    const sheetContainer = document.getElementById('spreadsheet-container');

    if (docxContainer) docxContainer.classList.add('hidden');
    if (pdfContainer) pdfContainer.classList.add('hidden');
    if (sheetContainer) sheetContainer.classList.add('hidden');

    if (doc.type === 'pdf') {
      if (pdfContainer) pdfContainer.classList.remove('hidden');
    } else if (doc.type === 'xlsx') {
      if (sheetContainer) sheetContainer.classList.remove('hidden');
    } else {
      if (docxContainer) docxContainer.classList.remove('hidden');
    }

    // Update Window and Document Titles
    document.title = `${doc.title} — Docly`;
    const infoTitle = document.getElementById('doc-info-title');
    const infoType = document.getElementById('doc-info-type');
    if (infoTitle) infoTitle.textContent = doc.title;
    if (infoType) infoType.textContent = doc.type.toUpperCase();

    this.showEditor();
  }

  onStateChanged(state, action) {
    if (action === 'HISTORY_CHANGE' || action === 'UNDO' || action === 'REDO') {
      const undoBtn = document.getElementById('qa-undo-btn');
      const redoBtn = document.getElementById('qa-redo-btn');
      if (undoBtn) undoBtn.style.opacity = this.store.canUndo() ? '1' : '0.4';
      if (redoBtn) redoBtn.style.opacity = this.store.canRedo() ? '1' : '0.4';
    }
  }

  showHub() {
    this.store.setState({ currentView: 'hub' });
    document.body.setAttribute('data-app-view', 'hub');
  }

  showEditor() {
    this.store.setState({ currentView: 'editor' });
    document.body.setAttribute('data-app-view', 'editor');
  }

  createNewDocument(type = 'docx', title = null) {
    const doc = this.tabManager.createDocument(type, title);
    this.showEditor();
    return doc;
  }

  getActiveDocument() {
    return this.tabManager.getActiveDocument();
  }

  async openFileDialogPrompt() {
    if (window.electronAPI && typeof window.electronAPI.openFileDialog === 'function') {
      try {
        const res = await window.electronAPI.openFileDialog();
        if (res && res.bytes) {
          const uint8 = new Uint8Array(res.bytes);
          await this.openFileFromBytes(res.fileName, uint8);
          return;
        }
      } catch (err) {
        console.error('Electron open dialog failed:', err);
        this.toasts.show(`Failed opening file: ${err.message}`, 'error');
      }
    }

    // Web browser fallback
    const input = document.getElementById('hidden-file-input');
    if (input) {
      input.value = '';
      input.click();
    }
  }

  async openFileFromBytes(name, bytes) {
    const ext = name.split('.').pop().toLowerCase();
    const doc = this.tabManager.createDocument(ext, name);
    // Keep an untouched copy for pdf-lib export (PDF.js worker detaches transferred ArrayBuffers)
    doc.pdfBytes = bytes.slice(0);

    this.showEditor();

    if (ext === 'pdf') {
      try {
        await this.pdfViewer.loadDocument(bytes.slice(0));
        this.toasts.show(`Loaded ${name}`, 'success');
      } catch (err) {
        console.error('PDF render failed:', err);
        this.toasts.show(`Failed to load PDF: ${err.message}`, 'error');
      }
    } else if (ext === 'xlsx') {
      this.toasts.show(`Loaded spreadsheet ${name}`, 'success');
    } else {
      const text = new TextDecoder().decode(bytes);
      const docxBody = document.getElementById('docx-page-body');
      if (docxBody) {
        docxBody.innerHTML = `<h1>${escapeHtml(name)}</h1><p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
      }
      this.toasts.show(`Loaded document ${name}`, 'success');
    }
  }

  async openFileFromDisk(file) {
    try {
      const buf = await file.arrayBuffer();
      const uint8 = new Uint8Array(buf);
      await this.openFileFromBytes(file.name, uint8);
    } catch (err) {
      console.error('Error reading disk file:', err);
      this.toasts.show(`Failed to open file: ${err.message}`, 'error');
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

// Instantiate and expose on window for legacy and test compatibility
export const app = new DoclyApp();
window.docly = app;

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => app.init());
} else {
  app.init();
}
