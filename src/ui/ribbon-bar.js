/**
 * Docly Ribbon Bar
 * Handles Office ribbon tab transitions, formatting actions, command bindings,
 * and dynamic state updates across DOCX, XLSX, PPTX, and PDF.
 */

export class RibbonBar {
  constructor(store, eventBus, commandRegistry) {
    this.store = store;
    this.eventBus = eventBus;
    this.commandRegistry = commandRegistry;
  }

  init() {
    this.bindTabSwitching();
    this.bindFormattingActions();
    this.bindDocumentSync();
    this.bindFileMenu();
  }

  bindTabSwitching() {
    document.querySelectorAll('.ribbon-tab-btn[data-ribbon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document
          .querySelectorAll('.ribbon-tab-btn[data-ribbon]')
          .forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.ribbon-pane').forEach((p) => p.classList.remove('active'));

        btn.classList.add('active');
        const paneId = `pane-${btn.dataset.ribbon}`;
        const targetPane = document.getElementById(paneId);
        if (targetPane) {
          targetPane.classList.add('active');
        }
      });
    });
  }

  bindFormattingActions() {
    // Connect buttons to command registry
    const bindCmd = (btnId, cmdId) => {
      this.commandRegistry.bindButton(btnId, cmdId);
    };

    // ── Clipboard Group ──
    bindCmd('btn-paste', 'edit.paste');
    bindCmd('btn-cut', 'edit.cut');
    bindCmd('btn-copy', 'edit.copy');

    // ── Font Group ──
    bindCmd('btn-font-grow', 'format.font-grow');
    bindCmd('btn-font-shrink', 'format.font-shrink');
    bindCmd('btn-clear-format', 'format.clear');
    bindCmd('btn-bold', 'format.bold');
    bindCmd('btn-italic', 'format.italic');
    bindCmd('btn-underline', 'format.underline');
    bindCmd('btn-strike', 'format.strike');

    // Font Family Select
    const fontSelect = document.getElementById('font-family-select');
    if (fontSelect) {
      fontSelect.addEventListener('change', (e) => {
        this.commandRegistry.execute('format.font-family', { value: e.target.value });
      });
    }

    // Font Size Select
    const sizeSelect = document.getElementById('font-size-select');
    if (sizeSelect) {
      sizeSelect.addEventListener('change', (e) => {
        this.commandRegistry.execute('format.font-size', { value: e.target.value });
      });
    }

    // Text Color Picker
    const colorPicker = document.getElementById('font-color-picker');
    if (colorPicker) {
      colorPicker.addEventListener('change', (e) => {
        this.commandRegistry.execute('format.text-color', { value: e.target.value });
        const line = document.getElementById('font-color-line');
        if (line) line.style.background = e.target.value;
      });
    }

    // Highlight Color Picker
    const bgPicker = document.getElementById('highlight-color-picker');
    if (bgPicker) {
      bgPicker.addEventListener('change', (e) => {
        this.commandRegistry.execute('format.highlight-color', { value: e.target.value });
        const line = document.getElementById('hl-color-line');
        if (line) line.style.background = e.target.value;
      });
    }

    // ── Paragraph Group ──
    bindCmd('btn-align-left', 'format.align-left');
    bindCmd('btn-align-center', 'format.align-center');
    bindCmd('btn-align-right', 'format.align-right');
    bindCmd('btn-align-justify', 'format.align-justify');
    bindCmd('btn-bullets', 'format.bullets');
    bindCmd('btn-numbers', 'format.numbers');
    bindCmd('btn-indent-less', 'format.indent-less');
    bindCmd('btn-indent-more', 'format.indent-more');

    // Styles Gallery
    document.querySelectorAll('.style-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        e.preventDefault();
        document.querySelectorAll('.style-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');

        const styleType = card.dataset.style;
        this.commandRegistry.execute('format.apply-style', { style: styleType });
      });
    });

    // ── Insert Tab ──
    bindCmd('btn-insert-table', 'insert.table');
    bindCmd('btn-insert-image', 'insert.image');
    bindCmd('btn-insert-shape', 'insert.shape');
    bindCmd('btn-insert-link', 'insert.link');
    bindCmd('btn-insert-comment', 'insert.comment');
    bindCmd('btn-insert-pagebreak', 'insert.pagebreak');

    // ── Layout Tab ──
    const marginsSelect = document.getElementById('layout-margins-select');
    if (marginsSelect) {
      marginsSelect.addEventListener('change', (e) => {
        this.commandRegistry.execute('layout.margins', { value: e.target.value });
      });
    }
    const orientSelect = document.getElementById('layout-orientation-select');
    if (orientSelect) {
      orientSelect.addEventListener('change', (e) => {
        this.commandRegistry.execute('layout.orientation', { value: e.target.value });
      });
    }
    const sizeSelect2 = document.getElementById('layout-size-select');
    if (sizeSelect2) {
      sizeSelect2.addEventListener('change', (e) => {
        this.commandRegistry.execute('layout.size', { value: e.target.value });
      });
    }

    // ── Review Tab ──
    bindCmd('btn-word-count', 'review.word-count');
    bindCmd('btn-spellcheck-toggle', 'review.spellcheck');
    bindCmd('btn-study-revision-panel', 'study.revision-panel');
    bindCmd('btn-study-quiz-me', 'study.quiz-me');
    bindCmd('btn-study-past-papers', 'study.past-papers');

    // ── View Tab ──
    bindCmd('btn-view-pagelayout', 'view.pagelayout');
    bindCmd('btn-view-darkmode', 'view.darkmode');
    bindCmd('btn-zoom-fitw', 'view.zoom-fit-width');
    bindCmd('btn-zoom-100', 'view.zoom-100');
    bindCmd('btn-zoom-fitp', 'view.zoom-fit-page');

    // ── PDF Tools Tab ──
    bindCmd('btn-pdf-mode-edit', 'pdf.mode-edit');
    bindCmd('btn-pdf-mode-highlight', 'pdf.mode-highlight');
    bindCmd('btn-pdf-mode-draw', 'pdf.mode-ink');
    bindCmd('btn-pdf-ocr', 'pdf.ocr');
    bindCmd('btn-pdf-highlight-fields', 'pdf.highlight-fields');
    bindCmd('btn-pdf-signature', 'pdf.signature');
    bindCmd('btn-pdf-rotate-page', 'pdf.rotate-page');
    bindCmd('btn-pdf-insert-page', 'pdf.insert-page');
    bindCmd('btn-pdf-delete-page', 'pdf.delete-page');
    bindCmd('btn-pdf-merge-pdf', 'pdf.merge-pdf');
    bindCmd('btn-export-pdf', 'pdf.export');

    // ── AI & Plugins Tab ──
    bindCmd('btn-ai-summarize', 'ai.summarize');
    bindCmd('btn-ai-exam-questions', 'ai.exam-questions');
    bindCmd('btn-ai-explain', 'ai.explain');
    bindCmd('btn-ai-quiz', 'ai.quiz');
  }

  bindFileMenu() {
    const fileBtn = document.getElementById('tab-btn-file');
    const overlay = document.getElementById('file-menu-overlay');
    const backBtn = document.getElementById('btn-file-menu-back');

    if (fileBtn && overlay) {
      fileBtn.addEventListener('click', () => {
        overlay.classList.remove('hidden');
      });
    }

    if (backBtn && overlay) {
      backBtn.addEventListener('click', () => {
        overlay.classList.add('hidden');
      });
    }

    // File tab navigation inside overlay
    document.querySelectorAll('.file-menu-item[data-file-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        document
          .querySelectorAll('.file-menu-item[data-file-tab]')
          .forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.file-tab-pane').forEach((p) => p.classList.remove('active'));

        tabBtn.classList.add('active');
        const paneId = `file-tab-${tabBtn.dataset.fileTab}`;
        const target = document.getElementById(paneId);
        if (target) target.classList.add('active');
      });
    });

    // Backstage export cards
    this.commandRegistry.bindButton('export-as-docx', 'file.export-docx');
    this.commandRegistry.bindButton('export-as-pdf', 'file.export-pdf');
    this.commandRegistry.bindButton('export-as-txt', 'file.export-txt');
    this.commandRegistry.bindButton('export-as-html', 'file.export-html');
    this.commandRegistry.bindButton('btn-file-close-doc', 'file.close-doc');
  }

  bindDocumentSync() {
    this.eventBus.on('doc:switched', (doc) => {
      if (!doc) return;
      const fileBtn = document.getElementById('tab-btn-file');
      if (fileBtn) {
        fileBtn.className = `ribbon-tab-btn file ${doc.type}`;
      }

      const pdfTab = document.getElementById('tab-btn-pdf');
      if (doc.type === 'pdf') {
        if (pdfTab) {
          pdfTab.style.display = 'inline-flex';
          pdfTab.click();
        }
      } else {
        if (pdfTab) pdfTab.style.display = 'none';
        const homeTab = document.querySelector('.ribbon-tab-btn[data-ribbon="home"]');
        if (homeTab) homeTab.click();
      }

      // Update UI button enabled/disabled states based on active document type
      this.commandRegistry.updateUI({ activeDoc: doc });
    });
  }
}
