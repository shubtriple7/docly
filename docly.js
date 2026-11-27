/**
 * DOCLY — ONLYOFFICE DesktopEditors Engine
 * Complete Office Suite for Documents (DOCX), Spreadsheets (XLSX), and In-Place PDF Editing.
 */

// ColorSampler for exact background masking and contrasting text detection
const DoclyColorSampler = {
  sampleBackground(canvas, x, y, width, height) {
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const cw = canvas.width;
      const ch = canvas.height;
      const samplePoints = [
        { x: Math.max(0, x - 4), y: Math.max(0, y - 2) },
        { x: Math.min(cw - 1, x + width + 4), y: Math.max(0, y - 2) },
        { x: Math.max(0, x - 4), y: Math.min(ch - 1, y + height + 2) },
        { x: Math.min(cw - 1, x + width + 4), y: Math.min(ch - 1, y + height + 2) },
        { x: Math.min(cw - 1, Math.max(0, x + width / 2)), y: Math.max(0, y - 4) },
        { x: Math.min(cw - 1, Math.max(0, x + width / 2)), y: Math.min(ch - 1, y + height + 4) }
      ];
      let rTotal = 0, gTotal = 0, bTotal = 0, count = 0;
      samplePoints.forEach(pt => {
        const p = ctx.getImageData(Math.floor(pt.x), Math.floor(pt.y), 1, 1).data;
        if (p[3] > 100) {
          rTotal += p[0];
          gTotal += p[1];
          bTotal += p[2];
          count++;
        }
      });
      if (count === 0) return '#ffffff';
      const r = Math.round(rTotal / count);
      const g = Math.round(gTotal / count);
      const b = Math.round(bTotal / count);
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    } catch (_) {
      return '#ffffff';
    }
  },
  sampleTextColor(canvas, x, y, width, height, bgHex) {
    try {
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const imgData = ctx.getImageData(Math.floor(x), Math.floor(y), Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
      const data = imgData.data;
      let bgR = 255, bgG = 255, bgB = 255;
      if (bgHex && bgHex.startsWith('#')) {
        bgR = parseInt(bgHex.slice(1, 3), 16) || 255;
        bgG = parseInt(bgHex.slice(3, 5), 16) || 255;
        bgB = parseInt(bgHex.slice(5, 7), 16) || 255;
      }
      let maxDist = 0;
      let bestR = 0, bestG = 0, bestB = 0;
      for (let i = 0; i < data.length; i += 16) {
        if (data[i + 3] < 128) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
        if (dist > maxDist) {
          maxDist = dist;
          bestR = r; bestG = g; bestB = b;
        }
      }
      if (maxDist < 30) {
        const bgLum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
        return bgLum > 0.5 ? '#1a1a1a' : '#ffffff';
      }
      return `#${bestR.toString(16).padStart(2, '0')}${bestG.toString(16).padStart(2, '0')}${bestB.toString(16).padStart(2, '0')}`;
    } catch (_) {
      return '#1a1a1a';
    }
  }
};

class DoclyEngine {
  constructor() {
    this.currentView     = 'hub';
    this.openDocuments   = [];
    this.activeDocId     = null;
    this.nextDocId       = 1;
    this.zoomLevel       = 100;
    this.isDarkMode      = false;
    this.recentFiles     = [];
    this.pdfDoc          = null;
    this.currentPdfBytes = null;
    this.pdfEdits        = {};
    this.activePdfTool   = 'edit'; // 'edit', 'highlight', 'draw'

    this.initRecentFiles();
    this.initDOM();
    this.initEvents();
    this.initRibbon();
    this.initSpreadsheet();
    this.initAI();
    this.initElectron();

    this.showHub();
  }

  /* ==================================================================
   *  Recent Files Data & Persistence
   * ================================================================*/
  initRecentFiles() {
    const saved = localStorage.getItem('docly_recent_files');
    if (saved) {
      try {
        this.recentFiles = JSON.parse(saved);
        return;
      } catch (_) {}
    }

    this.recentFiles = [
      {
        id: 'rec_1',
        name: 'Computer_Networks_Unit4_Notes.docx',
        type: 'docx',
        modified: 'Today, 22:15',
        size: '52 KB'
      },
      {
        id: 'rec_2',
        name: 'Computer_Networks_5Marks_Revision.pdf',
        type: 'pdf',
        modified: 'Today, 21:40',
        size: '148 KB'
      },
      {
        id: 'rec_3',
        name: 'Semester_Exam_Grades_Tracker.xlsx',
        type: 'xlsx',
        modified: 'Yesterday',
        size: '34 KB'
      },
      {
        id: 'rec_4',
        name: 'Operating_Systems_Process_Scheduling.docx',
        type: 'docx',
        modified: '2 days ago',
        size: '64 KB'
      }
    ];
    this.saveRecentFiles();
  }

  saveRecentFiles() {
    try {
      localStorage.setItem('docly_recent_files', JSON.stringify(this.recentFiles));
    } catch (_) {}
  }

  /* ==================================================================
   *  DOM Cache
   * ================================================================*/
  initDOM() {
    this.dom = {
      hubView           : document.getElementById('hub-view'),
      editorView        : document.getElementById('editor-view'),
      tabsBar           : document.getElementById('document-tabs-bar'),
      recentTbody       : document.getElementById('hub-recent-tbody'),
      filterInput       : document.getElementById('hub-filter-input'),
      hiddenFileInput   : document.getElementById('hidden-file-input'),

      // Stage containers
      docxContainer     : document.getElementById('docx-container'),
      docxSheet         : document.getElementById('docx-page-1'),
      pdfContainer      : document.getElementById('pdf-container'),
      pdfMount          : document.getElementById('pdf-pages-mount'),
      sheetContainer    : document.getElementById('spreadsheet-container'),
      sheetGridMount    : document.getElementById('sheet-grid-mount'),
      formulaInput      : document.getElementById('formula-input'),
      formulaBadge      : document.getElementById('formula-cell-badge'),
      activeDocBody     : document.getElementById('active-document-body'),

      // Drawers
      leftNav           : document.getElementById('editor-left-nav'),
      rightDrawer       : document.getElementById('editor-right-drawer'),
      fileMenuOverlay   : document.getElementById('file-menu-overlay'),

      // Status
      statusWordCount   : document.getElementById('status-word-count'),
      statusPageInfo    : document.getElementById('status-page-info'),
      statusZoomVal     : document.getElementById('status-zoom-val'),
      zoomSlider        : document.getElementById('zoom-range-slider'),

      // AI chat
      aiStream          : document.getElementById('ai-chat-stream'),
      aiInput           : document.getElementById('ai-user-prompt')
    };
  }

  /* ==================================================================
   *  View Switching: Hub vs Editor
   * ================================================================*/
  showHub() {
    this.currentView = 'hub';
    document.body.setAttribute('data-app-view', 'hub');

    if (this.dom.hubView) {
      this.dom.hubView.classList.remove('hidden');
      this.dom.hubView.style.display = 'flex';
    }
    if (this.dom.editorView) {
      this.dom.editorView.classList.add('hidden');
      this.dom.editorView.style.display = 'none';
    }
    this.renderRecentTable();
  }

  showEditor() {
    this.currentView = 'editor';
    document.body.setAttribute('data-app-view', 'editor');

    if (this.dom.hubView) {
      this.dom.hubView.classList.add('hidden');
      this.dom.hubView.style.display = 'none';
    }
    if (this.dom.editorView) {
      this.dom.editorView.classList.remove('hidden');
      this.dom.editorView.style.display = 'flex';
    }
    this.updateWordCount();
    this.updateHeadingsOutline();
  }

  /* ==================================================================
   *  Event Bindings
   * ================================================================*/
  initEvents() {
    // 1. Back to Hub Button in Editor Titlebar
    document.getElementById('btn-back-to-hub')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.showHub();
    });

    // 2. New Tab Button in Editor Titlebar
    document.getElementById('btn-new-tab')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.createNewDocument('docx', 'Untitled Document.docx');
    });

    // 3. Create New Cards (Document, Spreadsheet, Presentation, PDF)
    document.querySelectorAll('[data-create-type]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const type = btn.dataset.createType;
        if (type === 'docx') {
          this.createNewDocument('docx', 'New Document.docx');
        } else if (type === 'xlsx') {
          this.createNewDocument('xlsx', 'New Spreadsheet.xlsx');
        } else if (type === 'pptx') {
          this.createNewDocument('pptx', 'New Presentation.pptx');
        } else if (type === 'pdf') {
          this.loadSamplePDF();
        }
      });
    });

    // 4. Open Local File Buttons
    const triggerOpenFile = (e) => {
      if (e) e.preventDefault();
      this.openFileDialogPrompt();
    };
    document.getElementById('hub-open-file-btn')?.addEventListener('click', triggerOpenFile);
    document.getElementById('hub-browse-btn')?.addEventListener('click', triggerOpenFile);

    // Hidden file input change event
    this.dom.hiddenFileInput?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) this.openFileFromDisk(file);
    });

    // 5. Recent Files Filter
    this.dom.filterInput?.addEventListener('input', (e) => {
      this.renderRecentTable(e.target.value);
    });

    // 6. Navigation Left Drawer
    const toggleLeftNav = (e) => {
      if (e) e.preventDefault();
      this.dom.leftNav?.classList.toggle('collapsed');
    };
    document.getElementById('btn-toggle-left-nav')?.addEventListener('click', toggleLeftNav);
    document.getElementById('btn-close-left-nav')?.addEventListener('click', toggleLeftNav);

    // Left Nav Tabs (Outline, Pages, Search)
    document.querySelectorAll('.nav-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.nav-pane').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        const targetPane = document.getElementById(`nav-pane-${tab.dataset.navTab}`);
        if (targetPane) targetPane.classList.add('active');
      });
    });

    // Left Nav Search
    const searchInput = document.getElementById('editor-find-input');
    const searchCount = document.getElementById('editor-find-count');
    let currentMatchIndex = 0;
    let matchElements = [];

    const performSearch = () => {
      const q = searchInput?.value?.trim().toLowerCase();
      matchElements = [];
      if (!q) {
        if (searchCount) searchCount.textContent = '';
        return;
      }
      const activeStage = document.querySelector('.active-mode-container:not(.hidden)');
      if (!activeStage) return;
      const textNodes = [];
      const walk = document.createTreeWalker(activeStage, NodeFilter.SHOW_TEXT, null, false);
      let n;
      while (n = walk.nextNode()) {
        if (n.nodeValue.toLowerCase().includes(q)) {
          textNodes.push(n.parentElement);
        }
      }
      matchElements = textNodes;
      if (searchCount) searchCount.textContent = `${matchElements.length} found`;
      if (matchElements.length > 0) {
        currentMatchIndex = 0;
        matchElements[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };

    searchInput?.addEventListener('input', performSearch);
    document.getElementById('editor-find-next')?.addEventListener('click', () => {
      if (matchElements.length === 0) return;
      currentMatchIndex = (currentMatchIndex + 1) % matchElements.length;
      matchElements[currentMatchIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    document.getElementById('editor-find-prev')?.addEventListener('click', () => {
      if (matchElements.length === 0) return;
      currentMatchIndex = (currentMatchIndex - 1 + matchElements.length) % matchElements.length;
      matchElements[currentMatchIndex].scrollIntoView({ behavior: 'smooth', block: 'center' });
    });

    // 7. Right AI Drawer Toggle
    const toggleAI = (e) => {
      if (e) e.preventDefault();
      this.dom.rightDrawer?.classList.toggle('hidden');
      if (!this.dom.rightDrawer?.classList.contains('hidden')) {
        this.dom.aiInput?.focus();
      }
    };
    document.getElementById('titlebar-ai-btn')?.addEventListener('click', toggleAI);
    document.getElementById('btn-close-right-drawer')?.addEventListener('click', toggleAI);

    // 8. Settings & Preferences Panels
    const openSettings = (e) => {
      if (e) e.preventDefault();
      this.dom.fileMenuOverlay?.classList.remove('hidden');
      document.querySelectorAll('.file-menu-item').forEach(i => i.classList.remove('active'));
      document.querySelectorAll('.file-tab-pane').forEach(p => p.classList.remove('active'));
      const settingsTabBtn = document.querySelector('.file-menu-item[data-file-tab="settings"]');
      const settingsPane = document.getElementById('file-tab-settings');
      settingsTabBtn?.classList.add('active');
      settingsPane?.classList.add('active');
    };
    document.getElementById('hub-settings-btn')?.addEventListener('click', openSettings);
    document.getElementById('titlebar-settings-btn')?.addEventListener('click', openSettings);

    // 9. File Menu Fullscreen Overlay
    document.getElementById('tab-btn-file')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.dom.fileMenuOverlay?.classList.remove('hidden');
    });
    document.getElementById('btn-file-menu-back')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.dom.fileMenuOverlay?.classList.add('hidden');
    });
    document.getElementById('btn-file-close-doc')?.addEventListener('click', (e) => {
      e.preventDefault();
      this.dom.fileMenuOverlay?.classList.add('hidden');
      if (this.activeDocId) this.closeDocument(this.activeDocId);
    });

    document.querySelectorAll('.file-menu-item[data-file-tab]').forEach(item => {
      item.addEventListener('click', () => {
        document.querySelectorAll('.file-menu-item').forEach(i => i.classList.remove('active'));
        document.querySelectorAll('.file-tab-pane').forEach(p => p.classList.remove('active'));
        item.classList.add('active');
        const target = document.getElementById(`file-tab-${item.dataset.fileTab}`);
        if (target) target.classList.add('active');
      });
    });

    // Export formats in File menu
    document.getElementById('export-as-docx')?.addEventListener('click', () => {
      this.dom.fileMenuOverlay?.classList.add('hidden');
      this.exportCurrentDoc('docx');
    });
    document.getElementById('export-as-pdf')?.addEventListener('click', () => {
      this.dom.fileMenuOverlay?.classList.add('hidden');
      const doc = this.openDocuments.find(d => d.id === this.activeDocId);
      if (doc && doc.type === 'pdf') {
        this.exportPdfWithEdits();
      } else {
        this.exportCurrentDoc('pdf');
      }
    });
    document.getElementById('export-as-txt')?.addEventListener('click', () => {
      this.dom.fileMenuOverlay?.classList.add('hidden');
      this.exportCurrentDoc('txt');
    });
    document.getElementById('export-as-html')?.addEventListener('click', () => {
      this.dom.fileMenuOverlay?.classList.add('hidden');
      this.exportCurrentDoc('html');
    });

    // 10. PDF Tools Ribbon Buttons
    document.getElementById('btn-pdf-mode-edit')?.addEventListener('click', () => {
      this.setPdfTool('edit');
    });
    document.getElementById('btn-pdf-mode-highlight')?.addEventListener('click', () => {
      this.setPdfTool('highlight');
    });
    document.getElementById('btn-pdf-mode-draw')?.addEventListener('click', () => {
      this.setPdfTool('draw');
    });
    document.getElementById('btn-export-pdf')?.addEventListener('click', () => {
      this.exportPdfWithEdits();
    });

    // 11. AI Ribbon Buttons
    document.getElementById('btn-ai-summarize')?.addEventListener('click', () => {
      this.dom.rightDrawer?.classList.remove('hidden');
      this.askAI('Summarize this document with high-yield exam takeaways.');
    });
    document.getElementById('btn-ai-exam-questions')?.addEventListener('click', () => {
      this.dom.rightDrawer?.classList.remove('hidden');
      this.askAI('List top 5-mark exam questions with marking scheme.');
    });
    document.getElementById('btn-ai-explain')?.addEventListener('click', () => {
      this.dom.rightDrawer?.classList.remove('hidden');
      this.askAI('Explain TCP control flags (URG, ACK, PSH, RST, SYN, FIN).');
    });
    document.getElementById('btn-ai-quiz')?.addEventListener('click', () => {
      this.dom.rightDrawer?.classList.remove('hidden');
      this.askAI('Create a 4-question revision quiz with answers.');
    });

    // 12. Quick Access Buttons
    document.getElementById('qa-save-btn')?.addEventListener('click', () => this.saveCurrentDoc());
    document.getElementById('qa-undo-btn')?.addEventListener('click', () => document.execCommand('undo'));
    document.getElementById('qa-redo-btn')?.addEventListener('click', () => document.execCommand('redo'));

    // 13. Word Count Tracker
    this.dom.activeDocBody?.addEventListener('input', () => {
      this.updateWordCount();
      this.updateHeadingsOutline();
    });

    // 14. Zoom Controls in Statusbar
    this.dom.zoomSlider?.addEventListener('input', (e) => {
      this.setZoom(parseInt(e.target.value, 10));
    });
    document.getElementById('status-zoom-in')?.addEventListener('click', () => this.setZoom(this.zoomLevel + 10));
    document.getElementById('status-zoom-out')?.addEventListener('click', () => this.setZoom(this.zoomLevel - 10));
    document.getElementById('btn-zoom-fitw')?.addEventListener('click', () => this.setZoom(120));
    document.getElementById('btn-zoom-100')?.addEventListener('click', () => this.setZoom(100));
    document.getElementById('btn-zoom-fitp')?.addEventListener('click', () => this.setZoom(85));

    // 15. View Options in Ribbon
    document.getElementById('btn-view-darkmode')?.addEventListener('click', () => {
      this.isDarkMode = !this.isDarkMode;
      this.applyTheme(this.isDarkMode ? 'theme-dark' : 'theme-onlyoffice');
    });

    // 16. Keyboard Shortcuts
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.dom.fileMenuOverlay?.classList.add('hidden');
      }
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 's' || e.key === 'S') {
          e.preventDefault();
          this.saveCurrentDoc();
        } else if (e.key === 'o' || e.key === 'O') {
          e.preventDefault();
          this.openFileDialogPrompt();
        }
      }
    });

    // 17. Drag and Drop onto Hub
    const dropZone = document.getElementById('hub-drop-zone');
    if (dropZone) {
      ['dragover', 'dragenter'].forEach(evt => {
        dropZone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropZone.style.borderColor = 'var(--accent-doc)';
        });
      });
      ['dragleave', 'drop'].forEach(evt => {
        dropZone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropZone.style.borderColor = 'rgba(255, 255, 255, 0.14)';
        });
      });
      dropZone.addEventListener('drop', (e) => {
        const files = e.dataTransfer?.files;
        if (files && files.length > 0) this.openFileFromDisk(files[0]);
      });
    }

    // 18. Theme Selector
    document.getElementById('pref-theme-select')?.addEventListener('change', (e) => {
      this.applyTheme(e.target.value);
    });
  }

  setPdfTool(tool) {
    this.activePdfTool = tool;
    document.getElementById('btn-pdf-mode-edit')?.classList.toggle('active', tool === 'edit');
    document.getElementById('btn-pdf-mode-highlight')?.classList.toggle('active', tool === 'highlight');
    document.getElementById('btn-pdf-mode-draw')?.classList.toggle('active', tool === 'draw');
  }

  applyTheme(theme) {
    document.body.classList.remove('theme-onlyoffice', 'theme-dark', 'theme-sepia');
    document.body.classList.add(theme);
    const select = document.getElementById('pref-theme-select');
    if (select) select.value = theme;
  }

  /* ==================================================================
   *  ONLYOFFICE Ribbon System — Perfectly Mapped to index.html IDs
   * ================================================================*/
  initRibbon() {
    // 1. Ribbon Tab Switching
    document.querySelectorAll('.ribbon-tab-btn[data-ribbon]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.ribbon-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.ribbon-pane').forEach(p => p.classList.remove('active'));

        btn.classList.add('active');
        const paneId = `pane-${btn.dataset.ribbon}`;
        const targetPane = document.getElementById(paneId);
        if (targetPane) targetPane.classList.add('active');
      });
    });

    // Helper to bind command execution
    const bindExec = (id, command, value = null) => {
      document.getElementById(id)?.addEventListener('click', (e) => {
        e.preventDefault();
        document.execCommand(command, false, value);
        this.dom.activeDocBody?.focus();
        this.updateWordCount();
      });
    };

    // Home Pane Text Formatting
    bindExec('btn-bold', 'bold');
    bindExec('btn-italic', 'italic');
    bindExec('btn-underline', 'underline');
    bindExec('btn-strike', 'strikeThrough');
    bindExec('btn-align-left', 'justifyLeft');
    bindExec('btn-align-center', 'justifyCenter');
    bindExec('btn-align-right', 'justifyRight');
    bindExec('btn-align-justify', 'justifyFull');
    bindExec('btn-bullets', 'insertUnorderedList');
    bindExec('btn-numbers', 'insertOrderedList');
    bindExec('btn-indent-less', 'outdent');
    bindExec('btn-indent-more', 'indent');
    bindExec('btn-clear-format', 'removeFormat');
    bindExec('btn-cut', 'cut');
    bindExec('btn-copy', 'copy');
    bindExec('btn-paste', 'paste');

    // Font Family dropdown
    document.getElementById('font-family-select')?.addEventListener('change', (e) => {
      document.execCommand('fontName', false, e.target.value);
    });

    // Font Size dropdown
    document.getElementById('font-size-select')?.addEventListener('change', (e) => {
      document.execCommand('fontSize', false, e.target.value);
    });

    // Grow / Shrink Font
    document.getElementById('btn-font-grow')?.addEventListener('click', () => {
      const select = document.getElementById('font-size-select');
      if (select && select.selectedIndex < select.options.length - 1) {
        select.selectedIndex++;
        document.execCommand('fontSize', false, select.value);
      }
    });
    document.getElementById('btn-font-shrink')?.addEventListener('click', () => {
      const select = document.getElementById('font-size-select');
      if (select && select.selectedIndex > 0) {
        select.selectedIndex--;
        document.execCommand('fontSize', false, select.value);
      }
    });

    // Font Color picker
    const fontColorPicker = document.getElementById('font-color-picker');
    const fontColorLine = document.getElementById('font-color-line');
    fontColorPicker?.addEventListener('input', (e) => {
      document.execCommand('foreColor', false, e.target.value);
      if (fontColorLine) fontColorLine.style.background = e.target.value;
    });

    // Highlight Color picker
    const hlColorPicker = document.getElementById('highlight-color-picker');
    const hlColorLine = document.getElementById('hl-color-line');
    hlColorPicker?.addEventListener('input', (e) => {
      document.execCommand('hiliteColor', false, e.target.value);
      if (hlColorLine) hlColorLine.style.background = e.target.value;
    });

    // Heading Styles gallery
    document.querySelectorAll('.style-card').forEach(card => {
      card.addEventListener('click', () => {
        const style = card.dataset.style;
        document.querySelectorAll('.style-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');

        if (style === 'normal') document.execCommand('formatBlock', false, 'p');
        else if (style === 'h1') document.execCommand('formatBlock', false, 'h1');
        else if (style === 'h2') document.execCommand('formatBlock', false, 'h2');
        else if (style === 'h3') document.execCommand('formatBlock', false, 'h3');
        else if (style === 'title') document.execCommand('formatBlock', false, 'h1');
        else if (style === 'quote') document.execCommand('formatBlock', false, 'blockquote');
        this.updateHeadingsOutline();
      });
    });

    // Insert Pane Tools
    document.getElementById('btn-insert-table')?.addEventListener('click', () => {
      const tableHtml = `
        <table class="docly-styled-table">
          <thead>
            <tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr>
          </thead>
          <tbody>
            <tr><td>Cell 1</td><td>Cell 2</td><td>Cell 3</td></tr>
            <tr><td>Data A</td><td>Data B</td><td>Data C</td></tr>
          </tbody>
        </table>
        <p></p>
      `;
      document.execCommand('insertHTML', false, tableHtml);
    });

    document.getElementById('btn-insert-image')?.addEventListener('click', () => {
      const url = prompt('Enter Image URL (or paste image data URI):');
      if (url) document.execCommand('insertImage', false, url);
    });

    document.getElementById('btn-insert-link')?.addEventListener('click', () => {
      const url = prompt('Enter Web Link URL:');
      if (url) document.execCommand('createLink', false, url);
    });

    document.getElementById('btn-insert-shape')?.addEventListener('click', () => {
      const shapeHtml = `
        <div style="border: 2px solid var(--accent-doc); border-radius: 6px; padding: 12px; margin: 12px 0; background: rgba(37,99,235,0.04);">
          <strong>Important Note:</strong>
          <p>Highlight your core exam concepts here.</p>
        </div><p></p>
      `;
      document.execCommand('insertHTML', false, shapeHtml);
    });

    document.getElementById('btn-insert-comment')?.addEventListener('click', () => {
      const comment = prompt('Enter Revision Comment:');
      if (comment) {
        document.execCommand('insertHTML', false, `<span style="background: #fef08a; padding: 2px 4px; border-radius: 2px;" title="${escapeHtml(comment)}">[Note: ${escapeHtml(comment)}]</span>`);
      }
    });

    document.getElementById('btn-insert-pagebreak')?.addEventListener('click', () => {
      document.execCommand('insertHorizontalRule', false, null);
    });

    // Layout Pane Tools
    document.getElementById('layout-margins-select')?.addEventListener('change', (e) => {
      const sheet = this.dom.docxSheet;
      if (!sheet) return;
      if (e.target.value === 'narrow') sheet.style.padding = '30px 40px';
      else if (e.target.value === 'wide') sheet.style.padding = '80px 100px';
      else sheet.style.padding = '54px 64px';
    });

    document.getElementById('layout-orientation-select')?.addEventListener('change', (e) => {
      const sheet = this.dom.docxSheet;
      if (!sheet) return;
      if (e.target.value === 'landscape') {
        sheet.style.width = '1050px';
        sheet.style.minHeight = '750px';
      } else {
        sheet.style.width = '794px';
        sheet.style.minHeight = '1123px';
      }
    });

    // Review Pane Tools
    document.getElementById('btn-word-count')?.addEventListener('click', () => {
      const text = this.dom.activeDocBody?.innerText || '';
      const words = text.trim() ? text.trim().split(/\s+/).length : 0;
      const chars = text.length;
      alert(`Document Statistics:\n• Words: ${words}\n• Characters: ${chars}`);
    });

    document.getElementById('btn-spellcheck-toggle')?.addEventListener('click', () => {
      const body = this.dom.activeDocBody;
      if (body) {
        const current = body.getAttribute('spellcheck') === 'true';
        body.setAttribute('spellcheck', (!current).toString());
        alert(`Spellcheck ${!current ? 'Enabled' : 'Disabled'}`);
      }
    });
  }

  /* ==================================================================
   *  ONLYOFFICE Spreadsheet Engine (XLSX)
   * ================================================================*/
  initSpreadsheet() {
    this.sheetData = {};
    this.activeCell = 'A1';

    const mount = this.dom.sheetGridMount;
    if (!mount) return;
    mount.innerHTML = '';

    const table = document.createElement('table');
    table.className = 'spreadsheet-table';

    // Header row (Letters A-Z)
    const thead = document.createElement('thead');
    const headerRow = document.createElement('tr');
    headerRow.innerHTML = '<th class="corner-header"></th>';
    for (let c = 0; c < 26; c++) {
      const colLetter = String.fromCharCode(65 + c);
      const th = document.createElement('th');
      th.textContent = colLetter;
      th.dataset.col = colLetter;
      headerRow.appendChild(th);
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Body rows (1-30)
    const tbody = document.createElement('tbody');
    for (let r = 1; r <= 30; r++) {
      const tr = document.createElement('tr');
      const rowTh = document.createElement('th');
      rowTh.textContent = r;
      rowTh.className = 'row-header';
      tr.appendChild(rowTh);

      for (let c = 0; c < 26; c++) {
        const colLetter = String.fromCharCode(65 + c);
        const cellId = `${colLetter}${r}`;
        const td = document.createElement('td');
        td.contentEditable = "true";
        td.className = 'sheet-cell';
        td.dataset.cellId = cellId;

        td.addEventListener('focus', () => {
          this.activeCell = cellId;
          if (this.dom.formulaBadge) this.dom.formulaBadge.textContent = cellId;
          if (this.dom.formulaInput) this.dom.formulaInput.value = this.sheetData[cellId] || '';
          document.querySelectorAll('.sheet-cell.selected').forEach(el => el.classList.remove('selected'));
          td.classList.add('selected');
        });

        td.addEventListener('input', () => {
          this.sheetData[cellId] = td.innerText;
          if (this.dom.formulaInput) this.dom.formulaInput.value = td.innerText;
        });

        td.addEventListener('blur', () => {
          this.recalculateCell(cellId, td);
        });

        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    mount.appendChild(table);

    // Formula bar input sync
    this.dom.formulaInput?.addEventListener('input', (e) => {
      if (!this.activeCell) return;
      this.sheetData[this.activeCell] = e.target.value;
      const targetCell = document.querySelector(`[data-cell-id="${this.activeCell}"]`);
      if (targetCell) targetCell.innerText = e.target.value;
    });

    this.dom.formulaInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const targetCell = document.querySelector(`[data-cell-id="${this.activeCell}"]`);
        if (targetCell) {
          this.recalculateCell(this.activeCell, targetCell);
          targetCell.focus();
        }
      }
    });

    this.populateSampleSheet();
  }

  populateSampleSheet() {
    const sample = {
      'A1': 'Subject', 'B1': 'Internal (40)', 'C1': 'Exam (60)', 'D1': 'Total (100)',
      'A2': 'Computer Networks', 'B2': '38', 'C2': '54', 'D2': '=SUM(B2:C2)',
      'A3': 'Operating Systems', 'B3': '35', 'C3': '52', 'D3': '=SUM(B3:C3)',
      'A4': 'Database Systems', 'B4': '39', 'C4': '57', 'D4': '=SUM(B4:C4)',
      'A5': 'Average Score', 'B5': '=AVERAGE(B2:B4)', 'C5': '=AVERAGE(C2:C4)', 'D5': '=AVERAGE(D2:D4)'
    };

    Object.entries(sample).forEach(([cellId, val]) => {
      this.sheetData[cellId] = val;
      const cell = document.querySelector(`[data-cell-id="${cellId}"]`);
      if (cell) {
        cell.innerText = val;
        this.recalculateCell(cellId, cell);
      }
    });
  }

  recalculateCell(cellId, td) {
    const raw = this.sheetData[cellId] || td.innerText || '';
    if (raw.startsWith('=')) {
      try {
        const evaluated = this.evaluateFormula(raw);
        td.innerText = evaluated;
      } catch (err) {
        td.innerText = '#ERROR!';
      }
    }
  }

  evaluateFormula(expr) {
    const upper = expr.slice(1).toUpperCase().trim();
    if (upper.startsWith('SUM(') && upper.endsWith(')')) {
      const range = upper.slice(4, -1);
      const cells = this.getRangeCells(range);
      let sum = 0;
      cells.forEach(cid => {
        const val = parseFloat(this.sheetData[cid]) || 0;
        sum += val;
      });
      return sum;
    }
    if (upper.startsWith('AVERAGE(') && upper.endsWith(')')) {
      const range = upper.slice(8, -1);
      const cells = this.getRangeCells(range);
      let sum = 0, count = 0;
      cells.forEach(cid => {
        const val = parseFloat(this.sheetData[cid]);
        if (!isNaN(val)) {
          sum += val;
          count++;
        }
      });
      return count > 0 ? (sum / count).toFixed(1) : 0;
    }
    return expr;
  }

  getRangeCells(rangeStr) {
    const [start, end] = rangeStr.split(':');
    if (!start || !end) return [];
    const startCol = start.charCodeAt(0);
    const startRow = parseInt(start.slice(1), 10);
    const endCol = end.charCodeAt(0);
    const endRow = parseInt(end.slice(1), 10);

    const cells = [];
    for (let c = Math.min(startCol, endCol); c <= Math.max(startCol, endCol); c++) {
      for (let r = Math.min(startRow, endRow); r <= Math.max(startRow, endRow); r++) {
        cells.push(`${String.fromCharCode(c)}${r}`);
      }
    }
    return cells;
  }

  /* ==================================================================
   *  Document Lifecycle & Tabs
   * ================================================================*/
  createNewDocument(type = 'docx', title = 'Document.docx') {
    const id = `doc_${this.nextDocId++}`;
    const doc = {
      id,
      title,
      type,
      content: '',
      zoom: 100
    };
    this.openDocuments.push(doc);
    this.activateDocument(id);
    this.addRecentFile(title, type);
    this.showEditor();
  }

  activateDocument(id) {
    this.activeDocId = id;
    const doc = this.openDocuments.find(d => d.id === id);
    if (!doc) return;

    // Switch stage container based on document type
    this.dom.docxContainer.classList.add('hidden');
    this.dom.pdfContainer.classList.add('hidden');
    this.dom.sheetContainer.classList.add('hidden');

    const pdfTabBtn = document.getElementById('tab-btn-pdf');
    const fileBtn = document.getElementById('tab-btn-file');
    if (fileBtn) {
      fileBtn.className = `ribbon-tab-btn file ${doc.type}`;
    }

    if (doc.type === 'pdf') {
      this.dom.pdfContainer.classList.remove('hidden');
      if (pdfTabBtn) {
        pdfTabBtn.classList.remove('hidden');
        pdfTabBtn.click();
      }
    } else if (doc.type === 'xlsx') {
      this.dom.sheetContainer.classList.remove('hidden');
      if (pdfTabBtn) pdfTabBtn.classList.add('hidden');
      document.querySelector('[data-ribbon="home"]')?.click();
    } else {
      this.dom.docxContainer.classList.remove('hidden');
      if (pdfTabBtn) pdfTabBtn.classList.add('hidden');
      document.querySelector('[data-ribbon="home"]')?.click();
    }

    // Update document title info
    document.title = `${doc.title} — Docly`;
    const infoTitle = document.getElementById('doc-info-title');
    const infoType = document.getElementById('doc-info-type');
    if (infoTitle) infoTitle.textContent = doc.title;
    if (infoType) infoType.textContent = doc.type.toUpperCase();

    this.renderTabs();
  }

  closeDocument(id) {
    this.openDocuments = this.openDocuments.filter(d => d.id !== id);
    if (this.openDocuments.length === 0) {
      this.showHub();
    } else {
      this.activateDocument(this.openDocuments[this.openDocuments.length - 1].id);
    }
  }

  renderTabs() {
    const container = this.dom.tabsBar;
    if (!container) return;
    container.innerHTML = '';

    this.openDocuments.forEach(doc => {
      const tab = document.createElement('div');
      tab.className = `doc-tab ${doc.type} ${doc.id === this.activeDocId ? 'active' : ''}`;
      tab.innerHTML = `
        <span class="badge-icon ${doc.type}">${doc.type.toUpperCase().slice(0, 3)}</span>
        <span class="tab-title">${escapeHtml(doc.title)}</span>
        <span class="tab-close-btn">&times;</span>
      `;

      tab.addEventListener('click', (e) => {
        if (e.target.classList.contains('tab-close-btn')) {
          e.stopPropagation();
          this.closeDocument(doc.id);
        } else {
          this.activateDocument(doc.id);
        }
      });

      container.appendChild(tab);
    });
  }

  addRecentFile(name, type, size = '42 KB') {
    this.recentFiles = this.recentFiles.filter(f => f.name !== name);
    this.recentFiles.unshift({
      id: `rec_${Date.now()}`,
      name,
      type,
      modified: 'Just now',
      size
    });
    this.saveRecentFiles();
  }

  renderRecentTable(filter = '') {
    const tbody = this.dom.recentTbody;
    if (!tbody) return;
    tbody.innerHTML = '';

    const list = this.recentFiles.filter(f => !filter || f.name.toLowerCase().includes(filter.toLowerCase()));

    list.forEach(file => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>
          <div class="file-cell">
            <span class="badge-icon ${file.type}">${file.type.toUpperCase().slice(0, 3)}</span>
            <span>${escapeHtml(file.name)}</span>
          </div>
        </td>
        <td><span style="color:#8c919d">${file.type.toUpperCase()}</span></td>
        <td><span style="color:#8c919d">${file.modified}</span></td>
        <td style="text-align: right;">
          <button class="btn-subtle open-file-btn" style="padding: 3px 8px;">Open</button>
        </td>
      `;

      const openFn = () => {
        if (file.type === 'pdf') {
          this.loadSamplePDF(file.name);
        } else {
          this.createNewDocument(file.type, file.name);
        }
      };

      tr.querySelector('.file-cell').addEventListener('click', openFn);
      tr.querySelector('.open-file-btn').addEventListener('click', openFn);

      tbody.appendChild(tr);
    });
  }

  /* ==================================================================
   *  PDF Loading, In-Place Live Editing & Thumbnails
   * ================================================================*/
  async loadSamplePDF(customName) {
    const title = customName || 'Computer_Networks_5Marks_Revision.pdf';
    this.createNewDocument('pdf', title);

    if (typeof window.generateSamplePdf === 'function') {
      try {
        const bytes = await window.generateSamplePdf();
        await this.renderPDFData(bytes);
      } catch (err) {
        console.error('Failed to generate sample PDF:', err);
      }
    }
  }

  async renderPDFData(pdfBytes) {
    if (!window.pdfjsLib) return;
    this.currentPdfBytes = pdfBytes;
    this.pdfEdits = {};
    this.setPdfTool('edit');

    const mount = this.dom.pdfMount;
    mount.innerHTML = '';

    const thumbsList = document.getElementById('editor-thumbnails-list');
    if (thumbsList) thumbsList.innerHTML = '';

    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
    this.pdfDoc = await loadingTask.promise;

    for (let pageNum = 1; pageNum <= this.pdfDoc.numPages; pageNum++) {
      const page = await this.pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 1.25 });

      // Page wrapper
      const pageWrap = document.createElement('div');
      pageWrap.className = 'pdf-page-wrapper a4-page-sheet';
      pageWrap.id = `pdf-page-${pageNum}`;
      pageWrap.style.width = `${viewport.width}px`;
      pageWrap.style.minHeight = `${viewport.height}px`;
      pageWrap.style.padding = '0';
      pageWrap.style.position = 'relative';

      // Canvas
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');
      await page.render({ canvasContext: ctx, viewport }).promise;
      pageWrap.appendChild(canvas);

      // Overlay for edits & text blocks
      const overlay = document.createElement('div');
      overlay.className = 'page-edit-overlay';
      pageWrap.appendChild(overlay);

      // Extract text content & create interactive text items
      const textContent = await page.getTextContent();
      this.buildPdfTextOverlay(pageWrap, overlay, canvas, textContent, pageNum, viewport);

      mount.appendChild(pageWrap);

      // Render thumbnail in left drawer
      if (thumbsList) {
        this.renderPdfThumbnail(page, pageNum, thumbsList);
      }
    }

    // Update status page info
    if (this.dom.statusPageInfo) {
      this.dom.statusPageInfo.textContent = `Page 1 of ${this.pdfDoc.numPages}`;
    }
  }

  buildPdfTextOverlay(pageWrap, overlay, canvas, textContent, pageNum, viewport) {
    if (!textContent || !textContent.items) return;

    const rawItems = [];
    textContent.items.forEach(item => {
      const text = item.str;
      if (!text || (!text.trim() && text !== ' ')) return;

      const tx = item.transform;
      const [x, y] = viewport.convertToViewportPoint(tx[4], tx[5]);
      const pdfFontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);
      const fontSizePx = pdfFontSize * viewport.scale;

      const width = item.width ? (item.width * viewport.scale) : (text.length * fontSizePx * 0.55);
      const height = fontSizePx * 1.25;
      const top = y - height + 2;

      let fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      let isBold = false;
      let isItalic = false;

      if (fontSizePx >= 18 || pdfFontSize >= 14) {
        isBold = true;
      }
      if (item.fontName) {
        const fn = item.fontName.toLowerCase();
        if (fn.includes('bold') || fn.includes('heavy') || fn.includes('black')) isBold = true;
        if (fn.includes('oblique') || fn.includes('italic')) isItalic = true;
        if (fn.includes('courier') || fn.includes('mono')) fontFamily = '"JetBrains Mono", monospace';
        else if (fn.includes('times') || fn.includes('serif')) fontFamily = 'Georgia, serif';
      }

      rawItems.push({
        text,
        left: x,
        top,
        width,
        height,
        pdfX: tx[4],
        pdfY: tx[5],
        fontSizePx,
        pdfFontSize,
        fontFamily,
        isBold,
        isItalic
      });
    });

    rawItems.sort((a, b) => {
      if (Math.abs(a.top - b.top) > 5) return a.top - b.top;
      return a.left - b.left;
    });

    const lines = [];
    let curLine = null;
    rawItems.forEach(item => {
      if (!curLine) {
        curLine = { ...item, parts: [item.text] };
        return;
      }
      const sameLine = Math.abs(item.top - curLine.top) < 6;
      const gap = item.left - (curLine.left + curLine.width);
      const closeGap = gap < 28;

      if (sameLine && closeGap) {
        const lastPart = curLine.parts[curLine.parts.length - 1];
        const needSpace = gap > 3 && !lastPart.endsWith(' ') && !item.text.startsWith(' ');
        const newRight = Math.max(curLine.left + curLine.width, item.left + item.width);
        curLine.width = newRight - curLine.left;
        curLine.height = Math.max(curLine.height, item.height);
        if (needSpace) curLine.parts.push(' ');
        curLine.parts.push(item.text);
        if (item.isBold) curLine.isBold = true;
      } else {
        lines.push(curLine);
        curLine = { ...item, parts: [item.text] };
      }
    });
    if (curLine) lines.push(curLine);

    lines.forEach((line) => {
      const fullText = line.parts.join('');
      if (!fullText.trim()) return;

      const sampledBg = DoclyColorSampler.sampleBackground(canvas, line.left, line.top, line.width, line.height);
      const sampledText = DoclyColorSampler.sampleTextColor(canvas, line.left, line.top, line.width, line.height, sampledBg);

      const block = document.createElement('div');
      block.className = 'text-edit-block';
      block.style.left = `${Math.max(0, line.left - 2)}px`;
      block.style.top = `${Math.max(0, line.top - 1)}px`;
      block.style.width = `${Math.max(line.width + 6, 24)}px`;
      block.style.height = `${Math.max(line.height + 2, 16)}px`;
      block.title = "Click to edit text inline (Docly In-Place Editor)";
      block.dataset.currentText = fullText;

      block.addEventListener('click', (e) => {
        if (this.activePdfTool !== 'edit') return;
        e.stopPropagation();
        this.startInPlacePdfEdit(block, line, fullText, sampledBg, sampledText, pageNum, viewport, overlay);
      });

      overlay.appendChild(block);
    });
  }

  startInPlacePdfEdit(block, line, originalText, sampledBg, sampledText, pageNum, viewport, overlay) {
    if (block.classList.contains('editing')) return;
    block.classList.add('editing');
    block.innerHTML = '';

    ['tl', 'tr', 'bl', 'br'].forEach(corner => {
      const h = document.createElement('div');
      h.className = `adobe-handle ${corner}`;
      block.appendChild(h);
    });

    const currentVal = block.dataset.currentText || originalText;

    const editor = document.createElement('div');
    editor.className = 'inline-text-editor';
    editor.contentEditable = 'true';
    editor.spellcheck = false;
    editor.textContent = currentVal;

    editor.style.fontFamily = line.fontFamily;
    editor.style.fontSize = `${line.fontSizePx}px`;
    editor.style.fontWeight = line.isBold ? '700' : '400';
    editor.style.fontStyle = line.isItalic ? 'italic' : 'normal';
    editor.style.color = sampledText;
    editor.style.backgroundColor = sampledBg;
    editor.style.lineHeight = `${Math.round(line.height)}px`;
    editor.style.whiteSpace = 'pre';
    editor.style.outline = 'none';
    editor.style.border = 'none';
    editor.style.overflow = 'visible';
    editor.style.minWidth = '100%';
    editor.style.width = 'max-content';
    editor.style.display = 'inline-block';
    editor.style.boxSizing = 'border-box';
    editor.style.padding = '0 2px';

    block.appendChild(editor);
    editor.focus();

    // Place caret at end without selecting all text (avoids destroying line on typing)
    const sel = window.getSelection();
    if (sel) {
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }

    let isCommitted = false;
    const commit = () => {
      if (isCommitted) return;
      isCommitted = true;

      const val = editor.innerText.replace(/\r?\n$/, '');
      block.classList.remove('editing');
      block.dataset.currentText = val;
      block.innerHTML = '';

      if (val !== originalText) {
        if (!this.pdfEdits[pageNum]) this.pdfEdits[pageNum] = [];
        this.pdfEdits[pageNum] = this.pdfEdits[pageNum].filter(e => e.lineId !== `line_${pageNum}_${line.pdfX}_${line.pdfY}`);

        this.pdfEdits[pageNum].push({
          lineId: `line_${pageNum}_${line.pdfX}_${line.pdfY}`,
          type: 'text_edit',
          pageNum,
          pdfX: line.pdfX,
          pdfY: line.pdfY,
          width: line.width / viewport.scale,
          height: line.height / viewport.scale,
          maskBg: sampledBg,
          color: sampledText,
          fontSize: line.pdfFontSize,
          fontFamily: line.fontFamily,
          newText: val,
          bold: line.isBold,
          italic: line.isItalic
        });

        let mask = overlay.querySelector(`[data-mask-for="line_${pageNum}_${line.pdfX}_${line.pdfY}"]`);
        if (!mask) {
          mask = document.createElement('div');
          mask.className = 'committed-text-mask';
          mask.setAttribute('data-mask-for', `line_${pageNum}_${line.pdfX}_${line.pdfY}`);
          mask.style.left = `${Math.max(0, line.left - 2)}px`;
          mask.style.top = `${Math.max(0, line.top - 1)}px`;
          mask.style.minWidth = `${line.width + 6}px`;
          mask.style.minHeight = `${line.height + 2}px`;
          overlay.appendChild(mask);
        }
        mask.style.backgroundColor = sampledBg;
        mask.style.color = sampledText;
        mask.style.fontFamily = line.fontFamily;
        mask.style.fontSize = `${line.fontSizePx}px`;
        mask.style.fontWeight = line.isBold ? '700' : '400';
        mask.style.fontStyle = line.isItalic ? 'italic' : 'normal';
        mask.style.whiteSpace = 'pre';
        mask.textContent = val;
      }
    };

    editor.addEventListener('blur', commit);
    editor.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        commit();
      } else if (e.key === 'Escape') {
        editor.textContent = block.dataset.currentText || originalText;
        commit();
      }
    });
  }

  async renderPdfThumbnail(page, pageNum, container) {
    const thumbItem = document.createElement('div');
    thumbItem.className = 'thumb-item';
    if (pageNum === 1) thumbItem.classList.add('active');
    thumbItem.dataset.pageNum = pageNum;

    const wrap = document.createElement('div');
    wrap.className = 'thumb-canvas-wrap';

    const canvas = document.createElement('canvas');
    canvas.className = 'thumb-canvas';
    wrap.appendChild(canvas);

    const label = document.createElement('div');
    label.className = 'thumb-label';
    label.textContent = `Page ${pageNum}`;

    thumbItem.appendChild(wrap);
    thumbItem.appendChild(label);

    thumbItem.addEventListener('click', () => {
      container.querySelectorAll('.thumb-item').forEach(t => t.classList.remove('active'));
      thumbItem.classList.add('active');
      const targetPage = document.getElementById(`pdf-page-${pageNum}`);
      if (targetPage) targetPage.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    container.appendChild(thumbItem);

    const vp = page.getViewport({ scale: 0.2 });
    canvas.width = vp.width;
    canvas.height = vp.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  }

  async exportPdfWithEdits() {
    if (!this.currentPdfBytes) {
      window.print();
      return;
    }
    if (window.PDFExporter) {
      try {
        const bakedBytes = await window.PDFExporter.exportPdf(this.currentPdfBytes, { pages: this.pdfEdits });
        const blob = new Blob([bakedBytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        const curDoc = this.openDocuments.find(d => d.id === this.activeDocId);
        const name = curDoc ? curDoc.title.replace(/\.pdf$/i, '_edited.pdf') : 'Docly_Edited.pdf';
        a.download = name;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (err) {
        console.error('PDF export error:', err);
        window.print();
      }
    } else {
      window.print();
    }
  }

  /* ==================================================================
   *  Open Local Files (Both Electron & Web Support)
   * ================================================================*/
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
      }
    }

    // Web browser fallback
    if (this.dom.hiddenFileInput) {
      this.dom.hiddenFileInput.value = '';
      this.dom.hiddenFileInput.click();
    }
  }

  async openFileFromBytes(name, bytes) {
    const ext = name.split('.').pop().toLowerCase();
    if (ext === 'pdf') {
      this.createNewDocument('pdf', name);
      await this.renderPDFData(bytes);
    } else if (ext === 'xlsx') {
      this.createNewDocument('xlsx', name);
    } else {
      const text = new TextDecoder().decode(bytes);
      this.createNewDocument('docx', name);
      if (this.dom.activeDocBody) {
        this.dom.activeDocBody.innerHTML = `<h1>${escapeHtml(name)}</h1><p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
      }
    }
  }

  async openFileFromDisk(file) {
    if (!file) return;
    const name = file.name;
    const ext = name.split('.').pop().toLowerCase();

    if (ext === 'pdf') {
      const buf = await file.arrayBuffer();
      this.createNewDocument('pdf', name);
      await this.renderPDFData(new Uint8Array(buf));
    } else if (ext === 'xlsx') {
      this.createNewDocument('xlsx', name);
    } else {
      const text = await file.text();
      this.createNewDocument('docx', name);
      if (this.dom.activeDocBody) {
        this.dom.activeDocBody.innerHTML = `<h1>${escapeHtml(name)}</h1><p>${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
      }
    }
    if (this.dom.hiddenFileInput) this.dom.hiddenFileInput.value = '';
  }

  /* ==================================================================
   *  Docly AI Assistant Engine
   * ================================================================*/
  initAI() {
    // Quick chips
    document.querySelectorAll('.ai-chip-pill').forEach(chip => {
      chip.addEventListener('click', () => {
        const act = chip.dataset.aiAct;
        let prompt = '';
        if (act === 'summarize') prompt = 'Summarize this document with high-yield exam takeaways.';
        else if (act === '5marks') prompt = 'List top 5-mark exam questions with marking scheme.';
        else if (act === 'explain') prompt = 'Explain TCP control flags (URG, ACK, PSH, RST, SYN, FIN).';
        else if (act === 'quiz') prompt = 'Create a 4-question revision quiz with answers.';
        this.askAI(prompt);
      });
    });

    // Send button
    document.getElementById('ai-submit-prompt-btn')?.addEventListener('click', () => {
      const q = this.dom.aiInput?.value?.trim();
      if (q) {
        this.askAI(q);
        this.dom.aiInput.value = '';
      }
    });

    this.dom.aiInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const q = this.dom.aiInput.value.trim();
        if (q) {
          this.askAI(q);
          this.dom.aiInput.value = '';
        }
      }
    });
  }

  askAI(promptText) {
    const stream = this.dom.aiStream;
    if (!stream) return;

    // User message bubble
    const userBubble = document.createElement('div');
    userBubble.className = 'ai-bubble user';
    userBubble.innerHTML = `
      <div class="ai-bubble-avatar">You</div>
      <div class="ai-bubble-content"><p>${escapeHtml(promptText)}</p></div>
    `;
    stream.appendChild(userBubble);
    stream.scrollTop = stream.scrollHeight;

    // AI Response bubble
    setTimeout(() => {
      const responseHtml = this.generateAIAnswer(promptText);
      const aiBubble = document.createElement('div');
      aiBubble.className = 'ai-bubble assistant';
      aiBubble.innerHTML = `
        <div class="ai-bubble-avatar">AI</div>
        <div class="ai-bubble-content">
          ${responseHtml}
          <div style="margin-top: 8px;">
            <button class="btn-subtle insert-ai-btn" style="padding: 3px 8px; font-size: 11px;">Insert into Document</button>
          </div>
        </div>
      `;

      aiBubble.querySelector('.insert-ai-btn')?.addEventListener('click', () => {
        const insertText = aiBubble.querySelector('.ai-bubble-content p')?.innerText || promptText;
        document.execCommand('insertHTML', false, `<p><strong>[Docly AI]</strong> ${escapeHtml(insertText)}</p>`);
      });

      stream.appendChild(aiBubble);
      stream.scrollTop = stream.scrollHeight;
    }, 350);
  }

  generateAIAnswer(prompt) {
    const p = prompt.toLowerCase();
    if (p.includes('summarize') || p.includes('summary')) {
      return `
        <p><strong>Document Summary — Computer Networks:</strong></p>
        <p>• <strong>Transport Layer:</strong> Provides process-to-process delivery using 16-bit port addresses.</p>
        <p>• <strong>TCP vs UDP:</strong> TCP offers reliable, in-order byte stream with 3-way handshake; UDP is lightweight and low-latency.</p>
        <p>• <strong>Control Flags:</strong> URG, ACK, PSH, RST, SYN, FIN manage flow states.</p>
      `;
    }
    if (p.includes('5-mark') || p.includes('questions')) {
      return `
        <p><strong>Top 5-Mark Exam Questions:</strong></p>
        <p>1. <strong>Explain TCP Control Flags:</strong> 1 mark definition, 3 marks for 6 flags, 1 mark for use cases.</p>
        <p>2. <strong>TCP 3-Way Handshake:</strong> 2 marks diagram, 3 marks for SYN, SYN+ACK, and ACK step sequences.</p>
        <p>3. <strong>Compare TCP and UDP:</strong> Tabular comparison across 5 key features.</p>
      `;
    }
    if (p.includes('tcp') || p.includes('flag')) {
      return `
        <p><strong>TCP Control Flags:</strong></p>
        <p>• <strong>URG:</strong> Urgent pointer valid.<br>• <strong>ACK:</strong> Acknowledgement number valid.<br>• <strong>PSH:</strong> Push data directly to app.<br>• <strong>RST:</strong> Reset connection.<br>• <strong>SYN:</strong> Synchronize sequence numbers.<br>• <strong>FIN:</strong> Terminate data transmission.</p>
      `;
    }
    if (p.includes('quiz')) {
      return `
        <p><strong>Revision Quiz:</strong></p>
        <p>1. What is the port number range? <em>(Answer: 0 to 65535)</em><br>
        2. Which TCP flag initiates a connection? <em>(Answer: SYN)</em><br>
        3. Is UDP connection-oriented? <em>(Answer: No, connectionless)</em></p>
      `;
    }
    return `
      <p><strong>Analysis for "${escapeHtml(prompt)}":</strong></p>
      <p>This technical topic directly maps to core syllabus requirements. When drafting your exam response, ensure you state the 1-line definition, list 3 technical points, and reference the corresponding protocol architecture.</p>
    `;
  }

  /* ==================================================================
   *  Document Saving & Exporting
   * ================================================================*/
  saveCurrentDoc() {
    const doc = this.openDocuments.find(d => d.id === this.activeDocId);
    if (!doc) return;

    if (doc.type === 'pdf') {
      this.exportPdfWithEdits();
      return;
    }

    if (window.electronAPI) {
      this.exportCurrentDoc(doc.type);
      return;
    }

    alert(`Saved "${doc.title}" to local session.`);
  }

  exportCurrentDoc(format = 'docx') {
    const doc = this.openDocuments.find(d => d.id === this.activeDocId);
    const title = doc ? doc.title.replace(/\.[^/.]+$/, "") : "Document";

    let mime = 'text/plain';
    let ext = format;
    let content = '';

    if (format === 'html' || format === 'docx') {
      content = this.dom.activeDocBody?.innerHTML || '';
      mime = 'text/html';
    } else if (format === 'pdf') {
      window.print();
      return;
    } else {
      content = this.dom.activeDocBody?.innerText || '';
      mime = 'text/plain';
    }

    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ==================================================================
   *  Utilities & Stats
   * ================================================================*/
  updateWordCount() {
    const text = this.dom.activeDocBody?.innerText || '';
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    if (this.dom.statusWordCount) {
      this.dom.statusWordCount.textContent = `${words} words`;
    }
  }

  updateHeadingsOutline() {
    const tree = document.getElementById('headings-tree');
    if (!tree) return;
    tree.innerHTML = '';

    const headings = this.dom.activeDocBody?.querySelectorAll('h1, h2, h3') || [];
    headings.forEach((h) => {
      const item = document.createElement('div');
      const level = h.tagName.toLowerCase() === 'h1' ? '1' : (h.tagName.toLowerCase() === 'h2' ? '2' : '3');
      item.className = `heading-tree-item level-${level}`;
      item.textContent = h.textContent;
      item.addEventListener('click', () => {
        h.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      tree.appendChild(item);
    });
  }

  setZoom(level) {
    this.zoomLevel = Math.max(50, Math.min(200, level));
    if (this.dom.statusZoomVal) this.dom.statusZoomVal.textContent = `${this.zoomLevel}%`;
    if (this.dom.zoomSlider) this.dom.zoomSlider.value = this.zoomLevel;

    const paper = document.getElementById('paper-viewport');
    if (paper) {
      paper.style.transform = `scale(${this.zoomLevel / 100})`;
      paper.style.transformOrigin = 'top center';
    }
  }

  /* ==================================================================
   *  Electron Native IPC Bridge
   * ================================================================*/
  initElectron() {
    if (!window.electronAPI) return;

    window.electronAPI.onFileOpened((data) => {
      if (data && data.fileName) {
        this.openFileFromDisk({
          name: data.fileName,
          text: async () => data.bytes ? new TextDecoder().decode(new Uint8Array(data.bytes)) : '',
          arrayBuffer: async () => new Uint8Array(data.bytes).buffer
        });
      }
    });

    if (window.electronAPI.onTriggerAction) {
      window.electronAPI.onTriggerAction((action) => {
        this.handleMenuAction(action);
      });
    }
  }

  handleMenuAction(action) {
    switch (action) {
      case 'new-doc':
        this.createNewDocument('docx', 'New Document.docx');
        break;
      case 'new-sheet':
        this.createNewDocument('xlsx', 'New Spreadsheet.xlsx');
        break;
      case 'new-pdf':
        this.loadSamplePDF();
        break;
      case 'save-doc':
      case 'download-pdf':
        this.saveCurrentDoc();
        break;
      case 'undo':
        document.execCommand('undo');
        break;
      case 'redo':
        document.execCommand('redo');
        break;
      case 'zoom-in':
        this.setZoom(this.zoomLevel + 10);
        break;
      case 'zoom-out':
        this.setZoom(this.zoomLevel - 10);
        break;
      case 'zoom-reset':
        this.setZoom(100);
        break;
      case 'toggle-thumbs':
        this.dom.leftNav?.classList.toggle('collapsed');
        break;
      case 'toggle-ai':
        this.dom.rightDrawer?.classList.toggle('hidden');
        break;
      case 'ai-summarize':
        this.dom.rightDrawer?.classList.remove('hidden');
        this.askAI('Summarize this document with high-yield exam takeaways.');
        break;
      case 'ai-exam-questions':
        this.dom.rightDrawer?.classList.remove('hidden');
        this.askAI('List top 5-mark exam questions with marking scheme.');
        break;
      case 'open-settings':
        this.dom.fileMenuOverlay?.classList.remove('hidden');
        document.querySelector('.file-menu-item[data-file-tab="settings"]')?.click();
        break;
    }
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

window.addEventListener('DOMContentLoaded', () => {
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
  }
  window.docly = new DoclyEngine();
});
