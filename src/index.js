/**
 * Docly â€” ONLYOFFICE Desktop Editors Engine (Modular ES Architecture)
 * Central Application Coordinator
 */

import './viewer/pdfjs.js';
import { globalStore } from './core/store.js';
import { globalEventBus } from './core/event-bus.js';
import { globalCommandRegistry } from './core/command-registry.js';
import { TabManager } from './core/tab-manager.js';
import { ZoomController } from './viewer/zoom-controller.js';
import { ThumbnailDrawer } from './viewer/thumbnail-drawer.js';
import { PdfViewer } from './viewer/pdf-viewer.js';
import { readOfficePreview } from './office/office-preview.js';
import { writeOfficeDocument } from './office/office-writer.js';
import { DocumentTools } from './ui/document-tools.js';
import { ReadingLibrary } from './study/reading-library.js';
import { PortableWorkspace } from './study/portable-workspace.js';
import { TextEngine } from './pdf-editor/text-engine.js';
import { PdfExporter, hasDigitalSignature } from './exporter/pdf-exporter.js';
import { StudyManager } from './study/study-manager.js';
import { RevisionPanel } from './study/revision-panel.js';
import { QuizEngine } from './study/quiz-engine.js';
import { PastPaperAnalyzer } from './study/past-paper-analyzer.js';
import { StudyTracker } from './study/study-tracker.js';
import { AiRouter } from './ai/ai-router.js';
import { ToastManager } from './ui/toast-manager.js';
import { CommandPalette } from './ui/command-palette.js';
import { SpreadsheetGrid } from './ui/spreadsheet-grid.js';
import { RibbonBar } from './ui/ribbon-bar.js';
import { HubView } from './ui/hub-view.js';
import { SettingsDialog } from './ui/settings-dialog.js';
import { FindReplaceController } from './pdf-editor/find-replace.js';
import { DocxEditor } from './docx-editor/docx-editor.js';
import { PresentationEditor } from './presentation/presentation-editor.js';
import { PdfPageManager } from './pdf-editor/page-manager.js';
import { AnnotationManager } from './pdf-editor/annotation-manager.js';
import { FormEngine } from './pdf-editor/form-engine.js';
import { OcrEngine } from './pdf-editor/ocr-engine.js';
import { SignatureManager } from './pdf-editor/signature-manager.js';
import { SessionManager } from './core/session-manager.js';
import { ShortcutsModal } from './ui/shortcuts-modal.js';
import { AboutModal } from './ui/about-modal.js';
import { showInputModal } from './ui/input-modal.js';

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
    this.study = new StudyManager(this.store, this.eventBus, this.toasts);
    this.revisionPanel = new RevisionPanel(this.study, this.store, this.eventBus, this.toasts);
    this.ai = new AiRouter(this.eventBus);
    this.quizEngine = new QuizEngine(this.store, this.eventBus, this.toasts, this.ai.ollama);
    this.pastPapers = new PastPaperAnalyzer(this.store, this.eventBus, this.toasts);
    this.studyTracker = new StudyTracker(this.store, this.eventBus, this.toasts);
    this.study.setPdfViewer(this.pdfViewer);
    this.sessionManager = new SessionManager(this.store, this.eventBus, this.toasts, this.tabManager);
    this.sessionManager.reopenDocument = (doc, bytes) =>
      this.openFileFromBytes(doc.title, bytes, null, doc.filePath, doc.edits, doc.formData, doc);
    this.palette = new CommandPalette(this.commands, this.store, this.eventBus);
    this.ribbon = new RibbonBar(this.store, this.eventBus, this.commands);
    this.hub = new HubView(this.store, this.eventBus, this.tabManager);
    this.settings = new SettingsDialog(this.store, this.eventBus, this.sessionManager);
    this.shortcutsModal = new ShortcutsModal(this.eventBus);
    this.aboutModal = new AboutModal(this.eventBus);
    this.docxEditor = new DocxEditor(this.store, this.eventBus, this.toasts);
    this.presentation = new PresentationEditor(this.store, this.eventBus, this.toasts);
    this.pageManager = new PdfPageManager(this.pdfViewer, this.store, this.eventBus, this.toasts);
    this.annotations = new AnnotationManager(this.store, this.eventBus, this.toasts);
    this.formEngine = new FormEngine(this.store, this.eventBus, this.toasts);
    this.ocrEngine = new OcrEngine(this.store, this.eventBus, this.toasts, this.textEngine);
    this.signatures = new SignatureManager(this.store, this.eventBus, this.toasts);
    this.pdfViewer.setFormEngine(this.formEngine);
    this.pdfViewer.setOcrEngine(this.ocrEngine);
    this.signatures.setPdfViewer(this.pdfViewer);
    this.annotations.setPdfViewer(this.pdfViewer);
    this.annotations.setStudyManager(this.study);
    this.thumbnails.setPageManager(this.pageManager);
    this.sheetGrid = null;
    this.documentTools = new DocumentTools(this);
    this.readingLibrary = new ReadingLibrary(this);
    this.portableWorkspace = new PortableWorkspace(this);
    this.submitAiPrompt = null;
  }

  getExecutionContext(extra = {}) {
    return {
      activeDoc: this.getActiveDocument(),
      store: this.store,
      toasts: this.toasts,
      eventBus: this.eventBus,
      ...extra
    };
  }

  async extractActivePdfText(maxPages = 20) {
    const pdfDoc = this.pdfViewer && this.pdfViewer.pdfDoc;
    if (!pdfDoc) return { text: '', numPages: 0 };
    const limit = Math.min(pdfDoc.numPages || 0, maxPages);
    const parts = [];
    for (let i = 1; i <= limit; i++) {
      try {
        const page = await pdfDoc.getPage(i);
        const tc = await page.getTextContent();
        parts.push(tc.items.map((it) => it.str).join(' '));
      } catch {}
    }
    return { text: parts.join('\n\n'), numPages: pdfDoc.numPages || 0 };
  }

  applyHomeFormat(action, value, docxCallback) {
    const active = this.getActiveDocument();
    if (active && active.type === 'pdf') {
      if (action === 'highlight-color' && value) {
        this.annotations.highlightColor = value;
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) {
          this.study.highlightCurrentSelection(this.study.activeTag || 'concept');
          return;
        }
      }
      const applied = this.textEngine.applyFormatting(action, value);
      if (!applied) {
        this.toasts.show('Click any PDF text line to edit first before applying formatting.', 'info', 2200);
      }
      return;
    }
    docxCallback();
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
    this.shortcutsModal.init();
    this.aboutModal.init();
    this.sessionManager.init();

    // 2. Initialize Viewer Containers
    const pdfMount = document.getElementById('pdf-pages-mount');
    this.pdfViewer.init(pdfMount);

    const thumbsList = document.getElementById('editor-thumbnails-list');
    this.thumbnails.init(thumbsList);

    const sheetMount = document.getElementById('sheet-grid-mount');
    if (sheetMount) {
      this.sheetGrid = new SpreadsheetGrid(sheetMount);
      this.sheetGrid.init();
      this.sheetGrid.onChange = (editingCell) => {
        const doc = this.sheetDocument;
        if (doc) {
          doc.sheetState = this.sheetGrid.getState(editingCell);
          doc.isModified = true;
          this.eventBus.emit('doc:modified', doc);
        }
      };
    }

    const presMount = document.getElementById('presentation-mount');
    if (presMount) {
      this.presentation.init(presMount);
    }

    this.annotations.init();
    this.findReplace.init();
    this.studyTracker.initStatusBar();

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

  async startRevisionQuiz() {
    const doc = this.getActiveDocument();
    let contextText = '';
    if (doc?.type === 'pdf') {
      const docKey = this.study.getActiveDocKey();
      const highlights = docKey ? this.study.getAllHighlights(docKey) : [];
      contextText = highlights.map((h) => [h.text, h.note].filter(Boolean).join(' ')).join('\n\n').trim();
      if (!contextText) contextText = (await this.extractActivePdfText(5)).text.trim();
    } else if (doc?.type === 'docx') {
      contextText = document.getElementById('active-document-body')?.innerText.trim() || '';
    }
    if (doc !== this.getActiveDocument()) return;
    if (!contextText) {
      this.toasts.show('Open a document with readable text or add a highlight to start a revision quiz.', 'info');
      return;
    }
    this.toasts.show('Generating revision quiz...', 'info', 1500);
    const questions = await this.quizEngine.generateQuestions({ contextText, questionType: 'mcq', count: 5 });
    const isCurrent = () => doc === this.getActiveDocument();
    if (isCurrent()) this.quizEngine.startInteractiveQuiz(questions, doc.title, false, contextText, isCurrent);
  }

  async printActiveDocument() {
    const doc = this.getActiveDocument();
    if (!doc) {
      this.toasts.show('Open a document to print.', 'info');
      return;
    }
    if (doc.officeBytes || !['pdf', 'docx', 'xlsx', 'txt', 'html', 'htm'].includes(doc.type)) {
      this.toasts.show('Printing is unavailable for this document type or preview.', 'info');
      return;
    }
    if (document.getElementById('print-document')) return;
    document.getElementById('file-menu-overlay')?.classList.add('hidden');
    const output = document.createElement('div');
    output.id = 'print-document';
    document.body.appendChild(output);
    let task;
    try {
      if (doc.type === 'pdf') {
        let pdf = this.pdfViewer.pdfDoc;
        if (!doc.sourceEncrypted) {
          const bytes = await this.exporter.exportPdf(null, { download: false, preserveOriginal: true, forPrint: true });
          if (!bytes) return;
          task = window.pdfjsLib.getDocument({ data: bytes.slice() });
          pdf = await task.promise;
        }
        if (!pdf) throw new Error('The PDF is still loading.');
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          const page = await pdf.getPage(pageNumber);
          const original = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: Math.min(1.5, 1600 / Math.max(original.width, original.height)) });
          const canvas = document.createElement('canvas');
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          await page.render({ canvas, viewport, intent: 'print' }).promise;
          const sheet = document.createElement('div');
          sheet.className = 'docly-print-page';
          sheet.appendChild(canvas);
          output.appendChild(sheet);
        }
      } else {
        const content = doc.type === 'xlsx' ? document.querySelector('.docly-sheet-table') : this.docxEditor.getEditorElement();
        if (content) output.appendChild(content.cloneNode(true));
      }
      if (doc !== this.getActiveDocument()) return;
      if (window.electronAPI?.printDocument) {
        const result = await window.electronAPI.printDocument();
        if (!result.success && !/cancel/i.test(result.error || '')) throw new Error(result.error || 'The print job failed.');
      } else {
        window.print();
      }
    } catch (error) {
      this.toasts.show(`Print failed: ${error.message}`, 'error');
    } finally {
      output.remove();
      if (task) await task.destroy().catch(() => {});
    }
  }

  registerCoreCommands() {
    this.commands.register('tools.documents', {
      name: 'Document tools',
      category: 'File',
      run: () => this.documentTools.open()
    });
    // â”€â”€ FILE COMMANDS â”€â”€
    this.commands.register('file.new-doc', {
      name: 'New Document (DOCX)',
      category: 'File',
      shortcut: 'ctrl+n',
      run: () => {
        this.tabManager.createDocument('docx');
        this.showEditor();
      }
    });

    this.commands.register('file.new-sheet', {
      name: 'New Spreadsheet (XLSX)',
      category: 'File',
      run: () => {
        this.tabManager.createDocument('xlsx');
        this.showEditor();
      }
    });

    this.commands.register('file.new-pres', {
      name: 'New Presentation (PPTX)',
      category: 'File',
      run: () => {
        this.tabManager.createDocument('pptx');
        this.showEditor();
      }
    });

    this.commands.register('file.new-pdf', {
      name: 'New PDF Document',
      category: 'File',
      run: async () => {
        const { PDFDocument } = window.PDFLib || (await import('../vendor/pdf-lib.min.js'));
        const pdfDoc = await PDFDocument.create();
        pdfDoc.addPage([595.28, 841.89]); // A4
        const bytes = await pdfDoc.save();
        await this.openFileFromBytes('Document.pdf', bytes);
      }
    });

    this.commands.register('file.open', {
      name: 'Open File...',
      category: 'File',
      shortcut: 'ctrl+o',
      run: () => {
        document.getElementById('file-menu-overlay')?.classList.add('hidden');
        return this.openFileDialogPrompt();
      }
    });

    this.commands.register('file.save', {
      name: 'Save Document',
      category: 'File',
      shortcut: 'ctrl+s',
      run: async () => {
        const active = this.getActiveDocument();
        const editableOffice = ['docx', 'xlsx'].includes(active?.type) && !active.officeBytes;
        if (!active || (!editableOffice && !active.officeBytes && (active.type !== 'pdf' || !active.pdfBytes))) {
          this.toasts.show('Open a supported file to use native Save.', 'warning');
          return;
        }
        try {
          const api = window.electronAPI;
          if (!api?.saveFileDialog || !api.saveFileBytes) {
            if (active.officeBytes || editableOffice) {
              const bytes = active.officeBytes || await writeOfficeDocument(active);
              this.downloadBlob(new Blob([bytes]), active.title);
              return;
            }
            const bytes = await this.exporter.exportPdf();
            if (bytes) this.toasts.show('PDF download started.', 'info');
            return;
          }
          const target = await api.saveFileDialog(active.title);
          if (!target || this.getActiveDocument() !== active) return;
          const format = active.type;
          if (!target.toLowerCase().endsWith('.' + format)) throw new Error(`Choose a filename with the .${format} extension`);
          const bytes = active.officeBytes || (editableOffice ? await writeOfficeDocument(active) :
            await this.exporter.exportPdf(null, { download: false, preserveOriginal: true }));
          if (!bytes) return;
          const result = await api.saveFileBytes(target, bytes);
          if (!result.success) throw new Error(result.error || 'Could not write the document');
          active.filePath = target;
          active.isModified = false;
          if (this.readingLibrary.entry(active)) this.readingLibrary.queueSave();
          this.hub.recordRecent(active);
          const message = result.backupPath
            ? `Saved ${active.title}. Previous copy: ${result.backupPath}`
            : `Saved ${active.title}`;
          this.toasts.show(message, 'success');
        } catch (error) {
          this.toasts.show(`Save failed: ${error.message}`, 'error');
        }
      }
    });

    this.commands.register('file.save-as', {
      name: 'Save As...',
      category: 'File',
      shortcut: 'ctrl+shift+s',
      run: () => this.commands.execute('file.save')
    });

    this.commands.register('file.print', {
      name: 'Print...',
      category: 'File',
      shortcut: 'ctrl+p',
      run: () => this.printActiveDocument()
    });

    this.commands.register('file.export-docx', {
      name: 'Export as Word (.docx)',
      category: 'File',
      run: () => {
        this.toasts.show('Word export is unavailable. Export as plain text or HTML instead.', 'warning');
      }
    });

    this.commands.register('file.export-pdf', {
      name: 'Export as PDF (.pdf)',
      category: 'File',
      run: async () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          try {
            await this.exporter.exportPdf();
          } catch (error) {
            this.toasts.show(`PDF export failed: ${error.message}`, 'error');
          }
        } else {
          this.toasts.show('Generating PDF export...', 'info');
          const { PDFDocument, rgb, StandardFonts } = window.PDFLib || (await import('../vendor/pdf-lib.min.js'));
          const pdfDoc = await PDFDocument.create();
          const page = pdfDoc.addPage([595.28, 841.89]);
          const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
          const title = (active && active.title) || 'Docly Export';
          page.drawText(title, { x: 50, y: 790, size: 20, font, color: rgb(0.1, 0.1, 0.1) });
          const bytes = await pdfDoc.save();
          this.downloadBlob(new Blob([bytes], { type: 'application/pdf' }), `${title}.pdf`);
          this.toasts.show('Exported PDF successfully', 'success');
        }
      }
    });

    this.commands.register('file.export-txt', {
      name: 'Export as Plain Text (.txt)',
      category: 'File',
      run: () => {
        const active = this.getActiveDocument();
        const text = active ? (document.getElementById('active-document-body')?.innerText || active.title) : 'Document';
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        this.downloadBlob(blob, `${(active && active.title) || 'Document'}.txt`);
        this.toasts.show('Exported as Plain Text', 'success');
      }
    });

    this.commands.register('file.export-html', {
      name: 'Export as HTML (.html)',
      category: 'File',
      run: () => {
        const active = this.getActiveDocument();
        const htmlContent = active ? (document.getElementById('active-document-body')?.innerHTML || `<h1>${active.title}</h1>`) : '<h1>Document</h1>';
        const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${(active && active.title) || 'Docly Document'}</title></head><body>${htmlContent}</body></html>`;
        const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8' });
        this.downloadBlob(blob, `${(active && active.title) || 'Document'}.html`);
        this.toasts.show('Exported as HTML document', 'success');
      }
    });

    this.commands.register('file.close-doc', {
      name: 'Close Document',
      category: 'File',
      run: () => {
        const active = this.getActiveDocument();
        if (active) {
          this.tabManager.closeDocument(active.id);
          document.getElementById('file-menu-overlay')?.classList.add('hidden');
          this.toasts.show(`Closed ${active.title}`, 'info');
        }
      }
    });

    // â”€â”€ EDIT & CLIPBOARD COMMANDS â”€â”€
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

    this.commands.register('edit.cut', {
      name: 'Cut',
      category: 'Edit',
      shortcut: 'ctrl+x',
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'xlsx' && this.sheetGrid) {
          this.sheetGrid.cutSelection();
          this.toasts.show('Cut to clipboard', 'info');
        } else if (active && active.type === 'pdf') {
          const activeEl = document.activeElement;
          const isEditable = activeEl && (activeEl.isContentEditable || activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
          if (!isEditable) {
            this.toasts.show('Click a PDF text line to edit before cutting.', 'info');
            return;
          }
          document.execCommand('cut');
          this.toasts.show('Cut to clipboard', 'info');
        } else {
          document.execCommand('cut');
          this.toasts.show('Cut to clipboard', 'info');
        }
      }
    });

    this.commands.register('edit.copy', {
      name: 'Copy',
      category: 'Edit',
      shortcut: 'ctrl+c',
      run: async () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'xlsx' && this.sheetGrid) {
          this.sheetGrid.copySelection();
          this.toasts.show('Copied to clipboard', 'info');
        } else if (active && active.type === 'pdf') {
          const selText = window.getSelection()?.toString() || '';
          const activeEl = document.activeElement;
          const isInput = activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
          const textToCopy = selText || (isInput ? activeEl.value.slice(activeEl.selectionStart, activeEl.selectionEnd) : '');
          if (!textToCopy) {
            this.toasts.show('Select text or click a PDF text line to copy.', 'info');
            return;
          }
          try {
            await navigator.clipboard.writeText(textToCopy);
          } catch {
            document.execCommand('copy');
          }
          this.toasts.show('Copied to clipboard', 'info');
        } else {
          document.execCommand('copy');
          this.toasts.show('Copied to clipboard', 'info');
        }
      }
    });

    this.commands.register('edit.paste', {
      name: 'Paste',
      category: 'Edit',
      shortcut: 'ctrl+v',
      run: async () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'xlsx' && this.sheetGrid) {
          this.sheetGrid.pasteSelection();
          this.toasts.show('Pasted', 'info');
        } else if (active && active.type === 'pdf') {
          const activeEl = document.activeElement;
          const isEditable = activeEl && (activeEl.isContentEditable || activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA');
          if (!isEditable) {
            this.toasts.show('Click any PDF text line to edit before pasting.', 'info');
            return;
          }
          try {
            const clip = await navigator.clipboard.readText();
            if (clip) document.execCommand('insertText', false, clip);
          } catch {
            document.execCommand('paste');
          }
          this.toasts.show('Pasted', 'info');
        } else {
          document.execCommand('paste');
          this.toasts.show('Pasted', 'info');
        }
      }
    });

    this.commands.register('edit.find', {
      name: 'Find Text',
      category: 'Edit',
      shortcut: 'ctrl+f',
      run: () => {
        const navSearchBtn = document.querySelector('.nav-tab[data-nav-tab="search"]');
        if (navSearchBtn) navSearchBtn.click();
        const leftNav = document.getElementById('editor-left-nav');
        if (leftNav && leftNav.classList.contains('collapsed')) {
          leftNav.classList.remove('collapsed');
        }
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
        this.commands.execute('edit.find');
      }
    });

    // â”€â”€ FONT FORMATTING COMMANDS â”€â”€
    this.commands.register('format.font-grow', {
      name: 'Increase Font Size',
      category: 'Format',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => this.applyHomeFormat('font-grow', null, () => this.docxEditor.growFontSize())
    });

    this.commands.register('format.font-shrink', {
      name: 'Decrease Font Size',
      category: 'Format',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => this.applyHomeFormat('font-shrink', null, () => this.docxEditor.shrinkFontSize())
    });

    this.commands.register('format.clear', {
      name: 'Clear Formatting',
      category: 'Format',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => this.applyHomeFormat('clear', null, () => {
        this.docxEditor.clearFormatting();
        this.toasts.show('Formatting cleared', 'info');
      })
    });

    this.commands.register('format.bold', {
      name: 'Bold',
      category: 'Format',
      shortcut: 'ctrl+b',
      supportedTypes: ['all'],
      run: () => this.applyHomeFormat('bold', null, () => this.docxEditor.toggleBold())
    });

    this.commands.register('format.italic', {
      name: 'Italic',
      category: 'Format',
      shortcut: 'ctrl+i',
      supportedTypes: ['all'],
      run: () => this.applyHomeFormat('italic', null, () => this.docxEditor.toggleItalic())
    });

    this.commands.register('format.underline', {
      name: 'Underline',
      category: 'Format',
      shortcut: 'ctrl+u',
      supportedTypes: ['all'],
      run: () => this.applyHomeFormat('underline', null, () => this.docxEditor.toggleUnderline())
    });

    this.commands.register('format.strike', {
      name: 'Strikethrough',
      category: 'Format',
      supportedTypes: ['all'],
      run: () => this.applyHomeFormat('strike', null, () => this.docxEditor.toggleStrikethrough())
    });

    this.commands.register('format.font-family', {
      name: 'Change Font Family',
      category: 'Format',
      run: (ctx) => {
        if (ctx && ctx.value) {
          this.applyHomeFormat('font-family', ctx.value, () => this.docxEditor.setFontFamily(ctx.value));
        }
      }
    });

    this.commands.register('format.font-size', {
      name: 'Change Font Size',
      category: 'Format',
      run: (ctx) => {
        if (ctx && ctx.value) {
          this.applyHomeFormat('font-size', ctx.value, () => this.docxEditor.setFontSize(ctx.value));
        }
      }
    });

    this.commands.register('format.text-color', {
      name: 'Text Color',
      category: 'Format',
      run: (ctx) => {
        if (ctx && ctx.value) {
          this.applyHomeFormat('text-color', ctx.value, () => this.docxEditor.setTextColor(ctx.value));
        }
      }
    });

    this.commands.register('format.highlight-color', {
      name: 'Highlight Color',
      category: 'Format',
      run: (ctx) => {
        if (ctx && ctx.value) {
          this.applyHomeFormat('highlight-color', ctx.value, () => this.docxEditor.setHighlightColor(ctx.value));
        }
      }
    });

    this.commands.register('format.align-left', {
      name: 'Align Left',
      category: 'Paragraph',
      run: () => this.applyHomeFormat('align-left', null, () => this.docxEditor.alignLeft())
    });

    this.commands.register('format.align-center', {
      name: 'Align Center',
      category: 'Paragraph',
      run: () => this.applyHomeFormat('align-center', null, () => this.docxEditor.alignCenter())
    });

    this.commands.register('format.align-right', {
      name: 'Align Right',
      category: 'Paragraph',
      run: () => this.applyHomeFormat('align-right', null, () => this.docxEditor.alignRight())
    });

    this.commands.register('format.align-justify', {
      name: 'Justify',
      category: 'Paragraph',
      run: () => this.applyHomeFormat('align-justify', null, () => this.docxEditor.alignJustify())
    });

    this.commands.register('format.bullets', {
      name: 'Bullets',
      category: 'Paragraph',
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.toasts.show('Bulleted lists are for Document (.docx) mode; click a PDF line to edit text.', 'info');
          return;
        }
        this.docxEditor.toggleBullets();
      }
    });

    this.commands.register('format.numbers', {
      name: 'Numbering',
      category: 'Paragraph',
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.toasts.show('Numbered lists are for Document (.docx) mode; click a PDF line to edit text.', 'info');
          return;
        }
        this.docxEditor.toggleNumbering();
      }
    });

    this.commands.register('format.indent-less', {
      name: 'Decrease Indent',
      category: 'Paragraph',
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.toasts.show('Paragraph indentation applies to Document (.docx) files.', 'info');
          return;
        }
        this.docxEditor.outdent();
      }
    });

    this.commands.register('format.indent-more', {
      name: 'Increase Indent',
      category: 'Paragraph',
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.toasts.show('Paragraph indentation applies to Document (.docx) files.', 'info');
          return;
        }
        this.docxEditor.indent();
      }
    });

    this.commands.register('format.apply-style', {
      name: 'Apply Style',
      category: 'Format',
      run: (ctx) => {
        const style = ctx && ctx.style;
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          const sizeMap = { p: '11', h1: '24', h2: '18', h3: '14', title: '28', quote: '12' };
          this.applyHomeFormat('font-size', sizeMap[style] || '11', () => {});
          if (style === 'h1' || style === 'h2' || style === 'h3' || style === 'title') {
            this.textEngine.applyFormatting('bold', true);
          }
          return;
        }
        if (style === 'p') document.execCommand('formatBlock', false, '<p>');
        else if (style === 'h1') document.execCommand('formatBlock', false, '<h1>');
        else if (style === 'h2') document.execCommand('formatBlock', false, '<h2>');
        else if (style === 'h3') document.execCommand('formatBlock', false, '<h3>');
        else if (style === 'quote') document.execCommand('formatBlock', false, '<blockquote>');
      }
    });

    // â”€â”€ INSERT COMMANDS â”€â”€
    this.commands.register('insert.table', {
      name: 'Insert Table',
      category: 'Insert',
      supportedTypes: ['docx', 'xlsx', 'pptx'],
      disabledReason: 'Tables cannot be inserted into read-only PDF canvas directly',
      run: () => this.docxEditor.insertTable(3, 3)
    });

    this.commands.register('insert.image', {
      name: 'Insert Image',
      category: 'Insert',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.annotations.insertImage();
        } else if (active && active.type === 'pptx') {
          this.presentation.addImage();
        } else {
          this.docxEditor.insertImage();
        }
      }
    });

    this.commands.register('insert.shape', {
      name: 'Insert Shape',
      category: 'Insert',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.annotations.insertShape('rectangle');
        } else if (active && active.type === 'pptx') {
          this.presentation.addShape('rectangle');
        } else {
          this.docxEditor.insertShape('rectangle');
        }
      }
    });

    this.commands.register('insert.link', {
      name: 'Insert Hyperlink',
      category: 'Insert',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.annotations.insertLink();
        } else {
          this.docxEditor.insertLink();
        }
      }
    });

    this.commands.register('insert.comment', {
      name: 'Insert Comment',
      category: 'Insert',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          this.annotations.insertStickyNote();
        } else {
          this.toasts.show('Added margin comment', 'info');
        }
      }
    });

    this.commands.register('insert.pagebreak', {
      name: 'Insert Page Break',
      category: 'Insert',
      supportedTypes: ['docx', 'xlsx', 'pptx', 'pdf'],
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pptx') {
          this.presentation.addSlide();
        } else if (active && active.type === 'pdf') {
          this.pageManager.insertBlankPage();
        } else {
          this.docxEditor.insertPageBreak();
        }
      }
    });

    // â”€â”€ LAYOUT COMMANDS â”€â”€
    this.commands.register('layout.margins', {
      name: 'Page Margins',
      category: 'Layout',
      run: (ctx) => {
        const val = (ctx && ctx.value) || 'normal';
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          const mount = document.getElementById('pdf-pages-mount');
          if (mount) {
            const gap = val === 'narrow' ? '8px' : val === 'wide' ? '44px' : '20px';
            mount.style.gap = gap;
            mount.style.padding = val === 'narrow' ? '8px' : val === 'wide' ? '36px' : '20px';
          }
        } else {
          const body = document.getElementById('active-document-body');
          if (body) {
            body.style.padding = val === 'narrow' ? '30px' : val === 'wide' ? '80px' : '50px';
          }
        }
        this.toasts.show(`Page spacing / margins set to ${val}`, 'info');
      }
    });

    this.commands.register('layout.orientation', {
      name: 'Page Orientation',
      category: 'Layout',
      run: async (ctx) => {
        const val = (ctx && ctx.value) || 'portrait';
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          const pNum = this.pageManager.getCurrentPageNum();
          const vp = this.pdfViewer.pageViewports.get(pNum);
          const isLandscape = vp ? vp.width > vp.height : false;
          if ((val === 'landscape' && !isLandscape) || (val === 'portrait' && isLandscape)) {
            await this.pageManager.rotatePage(pNum, 90);
          } else {
            this.toasts.show(`Page ${pNum} is already ${val}`, 'info');
          }
          return;
        }
        const sheet = document.querySelector('.a4-page-sheet');
        if (sheet) {
          if (val === 'landscape') {
            sheet.style.width = '297mm';
            sheet.style.minHeight = '210mm';
          } else {
            sheet.style.width = '210mm';
            sheet.style.minHeight = '297mm';
          }
        }
        this.toasts.show(`Orientation: ${val}`, 'info');
      }
    });

    this.commands.register('layout.size', {
      name: 'Paper Size',
      category: 'Layout',
      run: (ctx) => {
        const val = (ctx && ctx.value) || 'a4';
        const sheet = document.querySelector('.a4-page-sheet');
        if (sheet) {
          if (val === 'letter') {
            sheet.style.width = '215.9mm';
            sheet.style.minHeight = '279.4mm';
          } else {
            sheet.style.width = '210mm';
            sheet.style.minHeight = '297mm';
          }
        }
        this.toasts.show(`Paper size set to ${val.toUpperCase()}`, 'info');
      }
    });

    // â”€â”€ REVIEW COMMANDS â”€â”€
    this.commands.register('review.word-count', {
      name: 'Word Count Statistics',
      category: 'Review',
      run: async () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf' && this.pdfViewer.pdfDoc) {
          const { text, numPages } = await this.extractActivePdfText(50);
          this.docxEditor.showWordCountDialog(text, numPages);
          return;
        }
        this.docxEditor.showWordCountDialog();
      }
    });

    this.commands.register('review.spellcheck', {
      name: 'Toggle Spell Check',
      category: 'Review',
      run: () => {
        const active = this.getActiveDocument();
        if (active && active.type === 'pdf') {
          const next = !this.textEngine.spellcheckEnabled;
          this.textEngine.setSpellcheck(next);
          document.getElementById('btn-spellcheck-toggle')?.classList.toggle('active', next);
          this.toasts.show(`Inline PDF spell check ${next ? 'enabled' : 'disabled'}`, 'info');
          return;
        }
        this.docxEditor.toggleSpellCheck();
      }
    });

    // â”€â”€ VIEW COMMANDS â”€â”€
    this.commands.register('view.pagelayout', {
      name: 'Page Layout View',
      category: 'View',
      run: () => {
        const mount = document.getElementById('pdf-pages-mount');
        const btn = document.getElementById('btn-view-pagelayout');
        if (mount) {
          const twoUp = mount.classList.toggle('two-page-spread');
          mount.style.display = 'flex';
          mount.style.flexDirection = twoUp ? 'row' : 'column';
          mount.style.flexWrap = twoUp ? 'wrap' : 'nowrap';
          mount.style.justifyContent = 'center';
          btn?.classList.toggle('active', !twoUp);
          this.toasts.show(twoUp ? 'Two-page spread layout enabled' : 'Single-page vertical layout enabled', 'info');
        } else {
          btn?.classList.add('active');
          this.toasts.show('Page Layout view enabled', 'info');
        }
      }
    });

    this.commands.register('view.darkmode', {
      name: 'Toggle Dark Canvas',
      category: 'View',
      run: () => {
        const stage = document.getElementById('editor-stage');
        if (stage) {
          const isDark = stage.classList.toggle('dark-canvas');
          stage.style.backgroundColor = isDark ? '#1a1d21' : '';
          document.getElementById('btn-view-darkmode')?.classList.toggle('active', isDark);
          this.toasts.show(`Dark Canvas ${isDark ? 'enabled' : 'disabled'}`, 'info');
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

    this.commands.register('view.zoom-100', {
      name: 'Zoom: 100%',
      category: 'View',
      shortcut: 'ctrl+0',
      run: () => this.zoom.resetZoom()
    });

    this.commands.register('view.zoom-fit-width', {
      name: 'Zoom: Fit Width',
      category: 'View',
      run: () => {
        let contentW = 794;
        const pNum = this.pageManager.getCurrentPageNum();
        const vp = this.pdfViewer.pageViewports.get(pNum);
        if (vp && vp.scale) {
          contentW = (vp.width / vp.scale) * this.pdfViewer.baseScale;
        }
        this.zoom.fitWidth(document.getElementById('editor-stage'), contentW);
      }
    });

    this.commands.register('view.zoom-fit-page', {
      name: 'Zoom: Fit Page',
      category: 'View',
      run: () => {
        let contentH = 1123;
        const pNum = this.pageManager.getCurrentPageNum();
        const vp = this.pdfViewer.pageViewports.get(pNum);
        if (vp && vp.scale) {
          contentH = (vp.height / vp.scale) * this.pdfViewer.baseScale;
        }
        this.zoom.fitPage(document.getElementById('editor-stage'), contentH);
      }
    });

    // â”€â”€ PDF TOOLS COMMANDS â”€â”€
    this.commands.register('pdf.mode-edit', {
      name: 'Edit PDF Text',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF editing mode',
      run: () => {
        this.store.setState({ activePdfTool: 'edit' });
        document.getElementById('btn-pdf-mode-edit')?.classList.add('active');
        document.getElementById('btn-pdf-mode-highlight')?.classList.remove('active');
        document.getElementById('btn-pdf-mode-draw')?.classList.remove('active');
        this.annotations.setTool('select');
        this.toasts.show('Text editing active. Click any line to edit.', 'info');
      }
    });

    this.commands.register('pdf.mode-highlight', {
      name: 'PDF Highlighter',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => {
        this.store.setState({ activePdfTool: 'highlight' });
        document.getElementById('btn-pdf-mode-highlight')?.classList.add('active');
        document.getElementById('btn-pdf-mode-edit')?.classList.remove('active');
        document.getElementById('btn-pdf-mode-draw')?.classList.remove('active');
        this.annotations.setTool('highlight');
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim()) {
          this.study.highlightCurrentSelection(this.study.activeTag || 'concept');
        } else {
          this.toasts.show('Highlighter active: click a line or drag over text to highlight.', 'info');
        }
      }
    });

    this.commands.register('pdf.mode-ink', {
      name: 'PDF Ink Pen',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => {
        this.store.setState({ activePdfTool: 'ink' });
        document.getElementById('btn-pdf-mode-draw')?.classList.add('active');
        document.getElementById('btn-pdf-mode-edit')?.classList.remove('active');
        document.getElementById('btn-pdf-mode-highlight')?.classList.remove('active');
        this.annotations.setTool('ink');
        this.toasts.show('Ink pen active: drag anywhere on the page to draw.', 'info');
      }
    });

    this.commands.register('pdf.export', {
      name: 'Download PDF',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.commands.execute('file.export-pdf')
    });

    this.commands.register('pdf.ocr', {
      name: 'Make Searchable (Offline OCR)',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => {
        if (!this.pdfViewer.pdfDoc) {
          this.toasts.show('No PDF document loaded for OCR.', 'warning');
          return;
        }
        this.ocrEngine.runOcrOnDocument(this.pdfViewer.pdfDoc);
      }
    });

    this.commands.register('pdf.highlight-fields', {
      name: 'Toggle Form Fields Highlight',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.formEngine.toggleFieldHighlight()
    });

    this.commands.register('pdf.signature', {
      name: 'Add Signature',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.signatures.openSignatureDialog()
    });

    this.commands.register('pdf.rotate-page', {
      name: 'Rotate Page 90Â° Clockwise',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.pageManager.rotatePage(null, 90)
    });

    this.commands.register('pdf.insert-page', {
      name: 'Insert Blank Page',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.pageManager.insertBlankPage()
    });

    this.commands.register('pdf.delete-page', {
      name: 'Delete Current Page',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.pageManager.deletePage()
    });

    this.commands.register('pdf.duplicate-page', {
      name: 'Duplicate Current Page',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.pageManager.duplicatePage()
    });

    this.commands.register('pdf.split-range', {
      name: 'Split PDF by Range',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: async () => {
        const range = await showInputModal({
          title: 'Split PDF by Page Range',
          label: 'Enter page ranges (e.g. 1-2, 3-5):',
          defaultValue: '1',
          confirmText: 'Split PDF'
        });
        if (range && range.trim()) this.pageManager.splitByRange(range.trim());
      }
    });

    this.commands.register('pdf.extract-page', {
      name: 'Extract Current Page',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => this.pageManager.extractPages([this.pageManager.getCurrentPageNum()])
    });

    this.commands.register('pdf.merge-pdf', {
      name: 'Merge External PDF',
      category: 'PDF Tools',
      supportedTypes: ['pdf'],
      disabledReason: 'Only available in PDF mode',
      run: () => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'application/pdf';
        input.onchange = async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          const buf = await file.arrayBuffer();
          await this.pageManager.mergePdfWithBytes(new Uint8Array(buf), file.name);
        };
        input.click();
      }
    });

    // â”€â”€ AI COMMANDS (Self-contained, non-blocking) â”€â”€
    this.commands.register('ai.toggle', {
      name: 'Toggle AI Assistant Drawer',
      category: 'AI',
      run: () => this.toggleAiDrawer()
    });

    this.commands.register('ai.summarize', {
      name: 'AI Summarize Document',
      category: 'AI',
      run: () => {
        this.toggleAiDrawer(true);
        const prompt = 'Summarize the essential topics in this document with key takeaways and page citations.';
        if (typeof this.submitAiPrompt === 'function') {
          this.submitAiPrompt(prompt);
        } else {
          this.toasts.show('AI Summary triggered in assistant panel', 'info');
        }
      }
    });

    this.commands.register('ai.exam-questions', {
      name: 'Generate Exam Questions',
      category: 'AI',
      run: () => {
        this.toggleAiDrawer(true);
        const prompt = 'Generate 5-mark and 10-mark exam questions with marking schemes from this document.';
        if (typeof this.submitAiPrompt === 'function') {
          this.submitAiPrompt(prompt);
        } else {
          this.toasts.show('Generating exam questions in assistant panel', 'info');
        }
      }
    });

    this.commands.register('ai.explain', {
      name: 'Explain Key Concepts',
      category: 'AI',
      run: () => {
        this.toggleAiDrawer(true);
        const prompt = 'Explain the core technical concepts in this document clearly with examples.';
        if (typeof this.submitAiPrompt === 'function') {
          this.submitAiPrompt(prompt);
        } else {
          this.toasts.show('Explaining concepts in assistant panel', 'info');
        }
      }
    });

    this.commands.register('ai.quiz', {
      name: 'Revision Quiz',
      category: 'AI',
      run: () => this.startRevisionQuiz()
    });

    this.commands.register('ai.key-terms', {
      name: 'Extract Key Terms & Definitions',
      category: 'AI',
      run: () => {
        this.toggleAiDrawer(true);
        const input = document.getElementById('ai-user-prompt');
        const send = document.getElementById('ai-submit-prompt-btn');
        if (input && send) {
          input.value = 'Extract all key technical terms, definitions, and formulas.';
          send.click();
        }
      }
    });

    this.commands.register('ai.pull-model', {
      name: 'Download Local AI Model',
      category: 'AI',
      run: () => {
        const btn = document.getElementById('btn-ollama-pull');
        if (btn) btn.click();
      }
    });

    this.commands.register('ai.summarize-page', {
      name: 'Summarize Current Page',
      category: 'AI',
      run: () => {
        this.toggleAiDrawer(true);
        const input = document.getElementById('ai-user-prompt');
        const send = document.getElementById('ai-submit-prompt-btn');
        if (input && send) {
          input.value = 'Summarize the current page with bullet points and key takeaways.';
          send.click();
        }
      }
    });

    // â”€â”€ STUDY & REVISION COMMANDS â”€â”€
    this.commands.register('study.highlight-selection', {
      name: 'Highlight Selected Text',
      category: 'Study',
      shortcut: 'ctrl+shift+h',
      run: (args) => {
        const tag = (args && args.tag) ? args.tag : 'concept';
        this.study.highlightCurrentSelection(tag);
      }
    });

    this.commands.register('study.revision-panel', {
      name: 'Toggle Revision Panel',
      category: 'Study',
      shortcut: 'ctrl+shift+r',
      run: () => {
        this.revisionPanel.toggle();
      }
    });

    this.commands.register('study.quiz-me', {
      name: 'Interactive Revision Quiz',
      category: 'Study',
      run: () => this.startRevisionQuiz()
    });

    this.commands.register('study.past-papers', {
      name: 'Past-Paper Question Clustering & Frequency',
      category: 'Study',
      run: () => {
        this.pastPapers.showAnalysisDialog(this.pdfViewer);
      }
    });

    this.commands.register('study.pomodoro-toggle', {
      name: 'Toggle Pomodoro Timer',
      category: 'Study',
      run: () => {
        this.studyTracker.togglePomodoro();
      }
    });

    this.commands.register('study.pomodoro-reset', {
      name: 'Reset Pomodoro Timer',
      category: 'Study',
      run: () => {
        this.studyTracker.resetPomodoro();
      }
    });

    this.commands.register('study.export-revision-pdf', {
      name: 'Export Revision Sheet (PDF)',
      category: 'Study',
      run: () => {
        this.revisionPanel.exportRevisionSheetPdf();
      }
    });

    this.commands.register('study.export-revision-md', {
      name: 'Export Revision Notes (Markdown)',
      category: 'Study',
      run: () => {
        this.revisionPanel.exportRevisionMarkdown();
      }
    });

    this.commands.register('study.export-anki', {
      name: 'Export Flashcards (Anki CSV)',
      category: 'Study',
      run: () => {
        this.revisionPanel.exportAnkiDeck();
      }
    });

    this.commands.register('study.flashcards', {
      name: 'Review Study Flashcards (SM-2)',
      category: 'Study',
      run: () => {
        this.quizEngine.startFlashcardReview(null, (source) => this.documentTools.openStudySource(source));
      }
    });

    this.commands.register('study.tag-settings', {
      name: 'Customize Study Tags & Colors',
      category: 'Study',
      run: () => {
        this.revisionPanel.showTagSettingsModal();
      }
    });

    // â”€â”€ PHASE 5: POLISH, SHORTCUTS, PREFERENCES & SESSION â”€â”€
    this.commands.register('help.shortcuts', {
      name: 'Keyboard Shortcuts Reference Screen',
      category: 'Help',
      shortcut: 'ctrl+/',
      run: () => {
        this.shortcutsModal.open();
      }
    });

    this.commands.register('help.about', {
      name: 'About Docly Desktop Editors',
      category: 'Help',
      run: () => {
        this.aboutModal.open();
      }
    });

    this.commands.register('settings.open', {
      name: 'Open Application Preferences',
      category: 'Settings',
      shortcut: 'ctrl+,',
      run: () => {
        this.settings.open();
      }
    });

    this.commands.register('file.restore-session', {
      name: 'Restore Previous Session Tabs & Edits',
      category: 'File',
      run: async () => {
        const available = await this.sessionManager.checkCrashRecovery();
        if (!available) this.toasts.show('No session is available to restore.', 'info');
      }
    });

    this.commands.register('view.command-palette', {
      name: 'Open Command Palette (Fuzzy Search)',
      category: 'View',
      shortcut: 'ctrl+k',
      run: () => {
        this.palette.open();
      }
    });
  }

  downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  toggleAiDrawer(forceOpen = null) {
    const drawer = document.getElementById('editor-right-drawer');
    if (!drawer) return;
    const shouldOpen = forceOpen !== null ? forceOpen : drawer.classList.contains('hidden');
    if (shouldOpen) {
      drawer.classList.remove('hidden');
      this.ai.refreshOnboardingStatus();
    } else {
      drawer.classList.add('hidden');
    }
  }

  restoreWorkspacePage(doc) {
    if (!doc.workspacePage || this.getActiveDocument() !== doc || this.pdfViewer.activePdfId !== doc.id) return;
    const number = Math.min(doc.workspacePage, this.pdfViewer.pdfDoc?.numPages || 1);
    doc.workspacePage = null;
    this.pdfViewer.scrollToPage(number);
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

    this.commands.bindButton('btn-new-tab', 'file.new-doc');
    this.docxEditor.getEditorElement()?.addEventListener('input', () => this.docxEditor.notifyChange());

    // Titlebar Quick Access Buttons
    this.commands.bindButton('qa-save-btn', 'file.save');
    this.commands.bindButton('qa-undo-btn', 'edit.undo');
    this.commands.bindButton('qa-redo-btn', 'edit.redo');

    // Titlebar AI Assistant Button
    document.getElementById('titlebar-ai-btn')?.addEventListener('click', () => {
      this.toggleAiDrawer();
    });

    // Titlebar Settings Button
    document.getElementById('titlebar-settings-btn')?.addEventListener('click', () => {
      this.settings.open();
    });

    // â”€â”€ HUB & FILE OPENING HANDLERS â”€â”€
    document.getElementById('hub-open-file-btn')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.openFileDialogPrompt();
    });

    this.commands.bindButton('hub-open-file-btn', 'file.open');
    this.commands.bindButton('hub-document-tools-btn', 'tools.documents');
    this.commands.bindButton('editor-document-tools-btn', 'tools.documents');
    this.commands.bindButton('hub-browse-computer-btn', 'file.open');
    this.commands.bindButton('workspace-restore-btn', 'file.restore-session');
    this.commands.bindButton('workspace-save-btn', 'file.save');
    this.commands.bindButton('btn-file-tab-print', 'file.print');
    this.commands.bindButton('workspace-zoom-out', 'view.zoom-out');
    this.commands.bindButton('workspace-zoom-in', 'view.zoom-in');
    this.commands.bindButton('workspace-zoom-reset', 'view.zoom-100');
    const createCommands = { docx: 'file.new-doc', xlsx: 'file.new-sheet', pptx: 'file.new-pres', pdf: 'file.new-pdf' };
    document.querySelectorAll('#hub-view [data-create-type]').forEach((button) => {
      this.commands.bindButton(button, createCommands[button.dataset.createType]);
    });
    const previousPage = document.getElementById('workspace-page-prev');
    const nextPage = document.getElementById('workspace-page-next');
    for (const [button, offset] of [[previousPage, -1], [nextPage, 1]]) {
      button.addEventListener('click', () => {
        const page = this.thumbnails.activePageNum + offset;
        if (page < 1 || page > this.thumbnails.totalPages) return;
        this.thumbnails.setActivePage(page);
        this.eventBus.emit('page:jump', page);
      });
    }
    this.eventBus.on('page:active', ({ page, total }) => {
      document.getElementById('workspace-page-count').textContent = total ? page + ' / ' + total : 'Page â€”';
      previousPage.disabled = page <= 1;
      nextPage.disabled = page >= total;
    });
    this.eventBus.on('zoom:changed', ({ zoomLevel }) => {
      document.getElementById('workspace-zoom-reset').textContent = zoomLevel + '%';
    });

    this.commands.bindButton('btn-file-tab-open', 'file.open');

    // Hidden File Input Change Handler (Handles File Browser / Native Picker Selection)
    const hiddenFileInput = document.getElementById('hidden-file-input');
    if (hiddenFileInput) {
      hiddenFileInput.addEventListener('change', async (e) => {
        const files = e.target.files;
        if (files && files.length > 0) {
          await this.openFileFromDisk(files[0]);
        }
        hiddenFileInput.value = '';
      });
    }

    // Global Window Drag and Drop Handlers
    window.addEventListener('dragover', (e) => {
      e.preventDefault();
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        this.openFileFromDisk(files[0]);
      }
    });

    // Native IPC Trigger for Opened Files (Windows "Open with...", Double-Click, CLI arg)
    if (window.electronAPI && typeof window.electronAPI.onFileOpened === 'function') {
      window.electronAPI.onFileOpened(async (data) => {
        if (data && data.bytes) {
          const uint8 = new Uint8Array(data.bytes);
          await this.openFileFromBytes(data.fileName, uint8, null, data.filePath);
        }
      });
    }

    // Bus event for open prompt
    this.eventBus.on('file:open-prompt', () => {
      this.openFileDialogPrompt();
    });

    // Navigation icon buttons in left strip
    document.querySelectorAll('.nav-icon-btn[data-drawer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const leftNav = document.getElementById('editor-left-nav');
        if (!leftNav) return;
        const targetDrawer = btn.dataset.drawer;
        const isCollapsed = leftNav.classList.contains('collapsed');

        if (isCollapsed) {
          leftNav.classList.remove('collapsed');
        }

        const navTab = document.querySelector(`.nav-tab[data-nav-tab="${targetDrawer}"]`);
        if (navTab) navTab.click();
      });
    });

    // Left Navigation Drawer Close Button
    document.getElementById('btn-close-left-nav')?.addEventListener('click', () => {
      document.getElementById('editor-left-nav')?.classList.add('collapsed');
    });

    // Right AI Drawer Close Button
    document.getElementById('btn-close-right-drawer')?.addEventListener('click', () => {
      document.getElementById('editor-right-drawer')?.classList.add('hidden');
    });

    // â”€â”€ AI Assistant Drawer Interactions â”€â”€
    this.ai.init(this.pdfViewer, this.study);

    const submitAiPrompt = async (promptText) => {
      if (!promptText || !promptText.trim()) return;
      const stream = document.getElementById('ai-chat-stream');
      const input = document.getElementById('ai-user-prompt');
      if (input) input.value = '';

      // User Bubble
      if (stream) {
        const uBubble = document.createElement('div');
        uBubble.className = 'ai-bubble user';
        uBubble.innerHTML = '<div class="ai-bubble-avatar">You</div><div class="ai-bubble-content"><p></p></div>';
        uBubble.querySelector('p').textContent = promptText;
        stream.appendChild(uBubble);
      }

      // Assistant Bubble
      let aContent = null;
      if (stream) {
        const aBubble = document.createElement('div');
        aBubble.className = 'ai-bubble assistant';
        aBubble.innerHTML = `<div class="ai-bubble-avatar">AI</div><div class="ai-bubble-content"><p>Thinking...</p></div>`;
        stream.appendChild(aBubble);
        aContent = aBubble.querySelector('.ai-bubble-content');
        stream.scrollTop = stream.scrollHeight;
      }

      await this.ai.ask(promptText, '', (chunk, full) => {
        if (aContent) {
          aContent.innerHTML = this.ai.formatWithCitations(full);
          if (stream) stream.scrollTop = stream.scrollHeight;
        }
      });
    };
    this.submitAiPrompt = submitAiPrompt;

    document.getElementById('ai-submit-prompt-btn')?.addEventListener('click', () => {
      const input = document.getElementById('ai-user-prompt');
      if (input) submitAiPrompt(input.value);
    });

    document.getElementById('ai-user-prompt')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        submitAiPrompt(e.target.value);
      }
    });

    // AI Action Chips
    document.querySelectorAll('.ai-chip-pill[data-ai-act]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const act = chip.dataset.aiAct;
        let prompt = '';
        if (act === 'summarize') prompt = 'Summarize the essential topics in this document.';
        else if (act === '5marks') prompt = 'Generate 5-mark exam questions with marking scheme.';
        else if (act === 'explain') prompt = 'Explain core technical concepts and architectural diagrams.';
        else if (act === 'quiz') return this.commands.execute('ai.quiz');
        submitAiPrompt(prompt);
      });
    });

    // Ribbon Tab "AI & Plugins" click switches to pane and opens drawer
    document.querySelector('.ribbon-tab-btn[data-ribbon="ai-tools"]')?.addEventListener('click', () => {
      this.toggleAiDrawer(true);
    });

    // Native Docly AI IPC triggers from main process
    if (window.electronAPI && typeof window.electronAPI.onTriggerAction === 'function') {
      window.electronAPI.onTriggerAction((action) => {
        switch (action) {
          case 'toggle-ai':
            this.toggleAiDrawer();
            break;
          case 'ai-summarize':
            this.toggleAiDrawer(true);
            submitAiPrompt('Summarize the essential topics in this document.');
            break;
          case 'ai-exam-questions':
            this.toggleAiDrawer(true);
            submitAiPrompt('Generate 5-mark exam questions with marking scheme.');
            break;
          case 'undo':
            this.commands.execute('edit.undo');
            break;
          case 'redo':
            this.commands.execute('edit.redo');
            break;
          case 'new-doc':
            this.commands.execute('file.new-doc');
            break;
          case 'new-sheet':
            this.commands.execute('file.new-sheet');
            break;
          case 'new-pdf':
            this.commands.execute('file.new-pdf');
            break;
          case 'save-doc':
            this.commands.execute('file.save');
            break;
          case 'save-as':
            this.commands.execute('file.save-as');
            break;
          case 'print-doc':
            this.commands.execute('file.print');
            break;
          case 'open-shortcuts':
            this.shortcutsModal.open();
            break;
          case 'open-about':
            this.aboutModal.open();
            break;
          case 'open-settings':
            this.settings.open();
            break;
          case 'open-palette':
            this.palette.open();
            break;
          case 'restore-session':
            this.sessionManager.checkCrashRecovery();
            break;
          case 'zoom-in':
            this.commands.execute('view.zoom-in');
            break;
          case 'zoom-out':
            this.commands.execute('view.zoom-out');
            break;
          case 'zoom-reset':
            this.commands.execute('view.zoom-100');
            break;
          case 'toggle-thumbs':
            this.thumbnails.toggle();
            break;
          default:
            console.log('Renderer received native action:', action);
        }
      });
    }

    // Navigation Tabs Switching (Headings, Pages, Search)
    document.querySelectorAll('.nav-tab[data-nav-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.nav-tab').forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.nav-pane').forEach((p) => p.classList.remove('active'));

        tab.classList.add('active');
        const paneId = `nav-pane-${tab.dataset.navTab}`;
        const target = document.getElementById(paneId);
        if (target) target.classList.add('active');
      });
    });

    // Listen to document switched events
    this.eventBus.on('doc:switched', async (doc) => {
      this.ai.activateDocument(doc.id);
      this.onDocumentSwitched(doc);
      if (doc.type === 'pdf') {
        await this.pdfViewer.showDocument(doc.id);
        this.restoreWorkspacePage(doc);
      }
    });
    this.eventBus.on('doc:closed', (documentId) => {
      this.pdfViewer.closeDocument(documentId);
      this.ai.documentIndexes.delete(documentId);
      this.ai.activateDocument(this.getActiveDocument()?.id ?? null);
    });

    // Jump to page requests
    this.eventBus.on('page:jump', (pageNum) => {
      this.pdfViewer.scrollToPage(pageNum);
    });
    this.eventBus.on('page:active', ({ page }) => {
      this.readingLibrary.visit(this.getActiveDocument(), page);
    });

    // View changed requests
    this.eventBus.on('view:changed', (view) => {
      if (view === 'hub') this.showHub();
      else this.showEditor();
    });

    // File dropped or opened from recent
    this.eventBus.on('file:dropped', (file) => {
      this.openFileFromDisk(file);
    });

    this.eventBus.on('file:open-recent', async (fileInfo) => {
      try {
        const result = fileInfo.path && await window.electronAPI?.readFileBytes(fileInfo.path);
        if (!result?.bytes) throw new Error(result?.error || 'The original file is unavailable.');
        await this.openFileFromBytes(fileInfo.name, new Uint8Array(result.bytes), null, fileInfo.path);
      } catch (error) {
        this.toasts.show(`Could not reopen ${fileInfo.name}: ${error.message}`, 'error');
      }
    });
  }

  onDocumentSwitched(doc) {
    if (!doc) return;

    this.ocrEngine.dismissBanner();
    const sheetDoc = doc.type === 'xlsx' && !doc.officeBytes ? doc : null;
    if (sheetDoc && sheetDoc !== this.sheetDocument) this.sheetGrid?.loadState(sheetDoc.sheetState);
    this.sheetDocument = sheetDoc;


    // Toggle stage containers
    const docxContainer = document.getElementById('docx-container');
    const pdfContainer = document.getElementById('pdf-container');
    const sheetContainer = document.getElementById('spreadsheet-container');
    const presContainer = document.getElementById('presentation-container');

    if (docxContainer) docxContainer.classList.add('hidden');
    if (pdfContainer) pdfContainer.classList.add('hidden');
    if (sheetContainer) sheetContainer.classList.add('hidden');
    if (presContainer) presContainer.classList.add('hidden');

    const office = document.getElementById('office-preview');
    const importedOffice = Boolean(doc.officeBytes);
    office.classList.toggle('hidden', !importedOffice);
    office.querySelector('pre').textContent = importedOffice ? doc.officePreview : '';
    if (!importedOffice && doc.type === 'pdf') {
      if (pdfContainer) pdfContainer.classList.remove('hidden');
    } else if (!importedOffice && doc.type === 'xlsx') {
      if (sheetContainer) sheetContainer.classList.remove('hidden');
    } else if (!importedOffice && doc.type === 'pptx') {
      if (presContainer) presContainer.classList.remove('hidden');
    } else {
      if (!importedOffice && docxContainer) {
        docxContainer.classList.remove('hidden');
        this.docxEditor.getEditorElement().setHTML(doc.content);
      }
    }

    this.hub.updateDocument(doc);

    // Update Window and Document Titles
    document.title = `${doc.title} â€” Docly`;
    const infoTitle = document.getElementById('doc-info-title');
    const infoType = document.getElementById('doc-info-type');
    if (infoTitle) infoTitle.textContent = doc.title;
    if (infoType) infoType.textContent = doc.type.toUpperCase();

    // Update command registry UI states
    this.commands.updateUI({ activeDoc: doc, toasts: this.toasts });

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
          await this.openFileFromBytes(res.fileName, uint8, null, res.filePath);
          return;
        }
        if (res === null) {
          return; // user canceled dialog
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

  async openFileFromBytes(name, bytes, password = null, filePath = null, edits = {}, formData = null, markup = {}) {
    const ext = name.split('.').pop().toLowerCase();
    if (['docx', 'xlsx', 'pptx'].includes(ext)) {
      try {
        const result = await readOfficePreview(bytes, ext, true);
        const doc = typeof result === 'string'
          ? this.tabManager.createDocument(ext, name, null, { officePreview: result, officeBytes: bytes.slice(), filePath })
          : this.tabManager.createDocument(ext, name, result.content, { sheetState: result.sheetState, filePath });
        if (filePath) this.hub.recordRecent(doc);
        return doc;
      } catch {
        this.toasts.show(`Cannot import ${name}. The Office package is invalid or unsupported.`, 'warning');
        return null;
      }
    }
    if (!['pdf', 'txt', 'html', 'htm'].includes(ext)) {
      this.toasts.show(`Cannot import ${name}. Supported files are PDF, plain text, and HTML source.`, 'warning');
      return null;
    }
    const text = ext === 'pdf' ? '' : new TextDecoder().decode(bytes);
    const content = ext === 'pdf' ? '' : `<h1>${escapeHtml(name)}</h1><p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
    const doc = this.tabManager.createDocument(ext, name, content);
    doc.filePath = filePath || null;
    doc.edits = edits || {};
    if (formData) doc.formData = Object.assign(Object.create(null), formData);
    if (markup.signatures) doc.signatures = markup.signatures;
    if (Array.isArray(markup.inkStrokes)) doc.inkStrokes = markup.inkStrokes;
    if (Array.isArray(markup.pdfAnnotations)) doc.pdfAnnotations = markup.pdfAnnotations;
    // Keep an untouched copy for pdf-lib export (PDF.js worker detaches transferred ArrayBuffers)
    doc.pdfBytes = bytes.slice(0);
    doc.pdfData = bytes.slice(0);

    this.showEditor();

    if (ext === 'pdf') {
      try {
        const loadedPdf = await this.pdfViewer.loadDocument(bytes.slice(0), password);
        if (!loadedPdf) return null;
        await this.readingLibrary.opened(doc);
        let signed = false;
        if (!doc.sourceEncrypted) {
          try {
            const original = await window.PDFLib.PDFDocument.load(doc.pdfBytes, { updateMetadata: false });
            signed = hasDigitalSignature(original);
          } catch (error) {
            console.warn('Could not check PDF signatures:', error.message);
          }
        }
        if (signed) {
          this.toasts.show('This PDF contains digital signatures. Saving edits will invalidate them.', 'warning', 8500);
        } else {
          this.toasts.show(`Loaded ${name}`, 'success');
        }

        // Non-blocking background index for RAG chat & citations
        setTimeout(async () => {
          if (this.openDocuments.includes(doc)) {
            const pages = [];
            for (let i = 1; i <= Math.min(loadedPdf.numPages, 40); i++) {
              try {
                const p = await loadedPdf.getPage(i);
                const tc = await p.getTextContent();
                const text = tc.items.map((it) => it.str).join(' ');
                pages.push({ pageNum: i, text });
              } catch {}
            }
            if (this.openDocuments.includes(doc)) {
              await this.ai.indexActiveDocument(pages, loadedPdf.fingerprints[0] || name, doc.id);
            }
          }
        }, 300);
      } catch (err) {
        console.error('PDF render failed:', err);
        this.toasts.show(`Failed to load PDF: ${err.message}`, 'error');
        return null;
      }
    } else {
      this.toasts.show(`Loaded document ${name}`, 'success');
    }
    if (filePath) this.hub.recordRecent(doc);
    return doc;
  }

  async openFileFromDisk(file) {
    if (!file) return;
    try {
      const native = await window.electronAPI?.openDroppedFile?.(file);
      if (native) {
        return await this.openFileFromBytes(native.fileName, new Uint8Array(native.bytes), null, native.filePath);
      }
      if (typeof file.arrayBuffer !== 'function') throw new Error('Unable to read selected file content');
      return await this.openFileFromBytes(file.name, new Uint8Array(await file.arrayBuffer()));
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
