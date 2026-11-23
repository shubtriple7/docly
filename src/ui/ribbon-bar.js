/**
 * Docly Ribbon Bar
 * Handles Office ribbon tab transitions, formatting actions and dynamic styling.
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
    const bindExec = (btnId, command, value = null) => {
      document.getElementById(btnId)?.addEventListener('click', (e) => {
        e.preventDefault();
        document.execCommand(command, false, value);
        document.getElementById('docx-page-body')?.focus();
      });
    };

    bindExec('btn-bold', 'bold');
    bindExec('btn-italic', 'italic');
    bindExec('btn-underline', 'underline');
    bindExec('btn-strike', 'strikeThrough');
    bindExec('btn-align-left', 'justifyLeft');
    bindExec('btn-align-center', 'justifyCenter');
    bindExec('btn-align-right', 'justifyRight');
    bindExec('btn-align-justify', 'justifyFull');
    bindExec('btn-list-bullet', 'insertUnorderedList');
    bindExec('btn-list-num', 'insertOrderedList');

    // Font Family Select
    const fontSelect = document.getElementById('font-family-select');
    if (fontSelect) {
      fontSelect.addEventListener('change', (e) => {
        document.execCommand('fontName', false, e.target.value);
      });
    }

    // Font Size Select
    const sizeSelect = document.getElementById('font-size-select');
    if (sizeSelect) {
      sizeSelect.addEventListener('change', (_e) => {
        document.execCommand('fontSize', false, '3'); // standard base
      });
    }

    // Text Color Picker
    const colorPicker = document.getElementById('text-color-picker');
    if (colorPicker) {
      colorPicker.addEventListener('input', (e) => {
        document.execCommand('foreColor', false, e.target.value);
        const line = document.getElementById('text-color-line');
        if (line) line.style.borderBottomColor = e.target.value;
      });
    }

    // Highlight Color Picker
    const bgPicker = document.getElementById('highlight-color-picker');
    if (bgPicker) {
      bgPicker.addEventListener('input', (e) => {
        document.execCommand('hiliteColor', false, e.target.value);
        const line = document.getElementById('highlight-color-line');
        if (line) line.style.borderBottomColor = e.target.value;
      });
    }

    // Styles Gallery
    document.querySelectorAll('.style-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        e.preventDefault();
        document.querySelectorAll('.style-card').forEach((c) => c.classList.remove('active'));
        card.classList.add('active');

        const styleType = card.dataset.style;
        if (styleType === 'p') document.execCommand('formatBlock', false, '<p>');
        else if (styleType === 'h1') document.execCommand('formatBlock', false, '<h1>');
        else if (styleType === 'h2') document.execCommand('formatBlock', false, '<h2>');
        else if (styleType === 'h3') document.execCommand('formatBlock', false, '<h3>');
        else if (styleType === 'quote') document.execCommand('formatBlock', false, '<blockquote>');
      });
    });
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
          pdfTab.classList.remove('hidden');
          pdfTab.click();
        }
      } else {
        if (pdfTab) pdfTab.classList.add('hidden');
        document.querySelector('.ribbon-tab-btn[data-ribbon="home"]')?.click();
      }
    });
  }
}
