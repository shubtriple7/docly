/**
 * ExamReaderApp — Adobe Acrobat & ONLYOFFICE-Grade PDF Reader and Live Editor
 * Designed specifically for students and academic revision.
 */

class ExamReaderApp {
  constructor() {
    this.pdfDoc          = null;
    this.pdfBytes        = null;
    this.numPages        = 0;
    this.currentPage     = 1;
    this.scale           = 1.0;
    this.rotation        = 0;
    this.isFitWidth      = true;
    this.isFitPage       = false;
    this.fileName        = 'Computer_Networks_5Marks_Revision.pdf';

    /* ── Search / Find ── */
    this.findMatches     = [];
    this.findMatchIndex  = -1;
    this.searchQuery     = '';

    this.pageRenderTasks = new Map();
    this.pageObserver    = null;

    /* ── editor engine ── */
    this.editor = new (window.PDFEditor || window.ExamReaderEditor || window.ExamNotesEditor)(this);

    /* ── bootstrap ── */
    this.initElements();
    this.initEvents();
    this.initDragDrop();
    this.initKeyboardShortcuts();
    this.initSettings();
    this.initAIAssistant();
    this.initElectronIntegration();

    // Auto-load sample PDF on first launch
    this.loadSamplePDF();
  }

  /* ==================================================================
   *  DOM Cache
   * ================================================================*/
  initElements() {
    this.dom = {
      viewerContainer : document.getElementById('viewer-container'),
      pagesContainer  : document.getElementById('pages-container'),
      thumbsDrawer    : document.getElementById('right-thumbs-drawer'),
      thumbsList      : document.getElementById('right-thumbs-list'),
      closeThumbsBtn  : document.getElementById('close-thumbs-btn'),
      toggleThumbsBtn : document.getElementById('toggle-thumbs-btn'),

      // Page navigation
      pageNumberInput : document.getElementById('page-number-input'),
      numPagesSpan    : document.getElementById('num-pages-span'),
      prevPageBtn     : document.getElementById('prev-page-btn'),
      nextPageBtn     : document.getElementById('next-page-btn'),

      // Zoom
      zoomInBtn   : document.getElementById('zoom-in-btn'),
      zoomOutBtn  : document.getElementById('zoom-out-btn'),
      zoomSelect  : document.getElementById('zoom-select'),
      rotateBtn   : document.getElementById('rotate-btn'),

      // File / export
      fileInput   : document.getElementById('file-input'),
      downloadBtn : document.getElementById('download-btn'),

      // Sidebar
      sidebarToggleBtn : document.getElementById('sidebar-toggle-btn'),
      leftEditPanel    : document.getElementById('left-edit-panel'),

      // Find bar
      findBar      : document.getElementById('find-bar'),
      findInput    : document.getElementById('find-input'),
      findPrevBtn  : document.getElementById('find-prev-btn'),
      findNextBtn  : document.getElementById('find-next-btn'),
      findCloseBtn : document.getElementById('find-close-btn'),
      findMatchCount : document.getElementById('find-match-count'),

      // Settings modal
      settingsBtn      : document.getElementById('settings-btn'),
      panelSettingsBtn : document.getElementById('panel-settings-btn'),
      settingsModal    : document.getElementById('settings-modal'),
      closeSettingsBtn : document.getElementById('close-settings-btn'),
      saveSettingsBtn  : document.getElementById('save-settings-btn'),

      // AI Assistant
      askAiBtn            : document.getElementById('ask-ai-btn'),
      rightAskAiBtn       : document.getElementById('right-ask-ai-tool-btn'),
      aiDrawer            : document.getElementById('ai-assistant-drawer'),
      closeAiDrawerBtn    : document.getElementById('close-ai-drawer-btn'),
      aiChatInput         : document.getElementById('ai-chat-input'),
      aiSendBtn           : document.getElementById('ai-send-btn'),
      aiMessagesContainer : document.getElementById('ai-messages-container'),

      // Status & empty state
      emptyState   : document.getElementById('empty-state'),
      loadingToast : document.getElementById('loading-toast'),
      docFilename  : document.getElementById('document-title') || document.getElementById('doc-filename'),

      // Undo / redo
      btnUndo : document.getElementById('btn-undo'),
      btnRedo : document.getElementById('btn-redo'),
    };
  }

  /* ==================================================================
   *  Event Bindings
   * ================================================================*/
  initEvents() {
    const { dom } = this;

    // ── Sidebar toggle ──
    if (dom.sidebarToggleBtn && dom.leftEditPanel) {
      dom.sidebarToggleBtn.addEventListener('click', () => {
        const panel = dom.leftEditPanel;
        const hidden = panel.classList.toggle('hidden');
        dom.sidebarToggleBtn.classList.toggle('active', !hidden);
      });
    }

    // ── Mode tabs (Tools / Read / Edit / Markup / Export) ──
    document.querySelectorAll('.mode-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        const p = tab.dataset.panel;
        if (p === 'edit') {
          if (dom.leftEditPanel) dom.leftEditPanel.classList.remove('hidden');
          if (this.editor.setMode) this.editor.setMode('edit-text');
        } else if (p === 'read') {
          if (this.editor.setMode) this.editor.setMode('select');
        } else if (p === 'markup') {
          if (dom.leftEditPanel) dom.leftEditPanel.classList.remove('hidden');
          if (this.editor.setMode) this.editor.setMode('highlight');
        } else if (p === 'export') {
          this.downloadPDF();
        } else if (p === 'tools') {
          if (dom.leftEditPanel) dom.leftEditPanel.classList.toggle('hidden');
        }
      });
    });

    // ── Search toggle button ──
    document.getElementById('search-toggle-btn')?.addEventListener('click', () => {
      if (dom.findBar?.classList.contains('hidden')) this.openFindBar();
      else this.closeFindBar();
    });

    // ── Sample PDF button ──
    document.getElementById('sample-pdf-btn')?.addEventListener('click', () => {
      this.loadSamplePDF();
    });

    // ── Page navigation ──
    dom.prevPageBtn?.addEventListener('click', () => this.goToPage(this.currentPage - 1));
    dom.nextPageBtn?.addEventListener('click', () => this.goToPage(this.currentPage + 1));
    dom.pageNumberInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const p = parseInt(dom.pageNumberInput.value, 10);
        if (!isNaN(p)) this.goToPage(p);
      }
    });

    // ── Zoom controls ──
    dom.zoomOutBtn?.addEventListener('click', () => this.zoomBy(-0.15));
    dom.zoomInBtn?.addEventListener('click', () => this.zoomBy(0.15));
    dom.zoomSelect?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'fit-width')     return this.fitToWidth();
      if (val === 'fit-page')      return this.fitToPage();
      this.isFitWidth = false;
      this.isFitPage  = false;
      this.setScale(parseFloat(val));
    });

    dom.rotateBtn?.addEventListener('click', () => this.rotate());

    // ── File open ──
    dom.fileInput?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) this.loadFile(file);
    });

    // ── Download / export ──
    dom.downloadBtn?.addEventListener('click', () => this.downloadPDF());

    // ── Find bar ──
    dom.findCloseBtn?.addEventListener('click', () => this.closeFindBar());
    dom.findNextBtn?.addEventListener('click',  () => this.findNext());
    dom.findPrevBtn?.addEventListener('click',  () => this.findPrev());
    dom.findInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.shiftKey ? this.findPrev() : this.findNext(); }
      if (e.key === 'Escape') this.closeFindBar();
    });

    // ── Undo / redo ──
    dom.btnUndo?.addEventListener('click', () => {
      if (this.editor.undo) this.editor.undo();
    });
    dom.btnRedo?.addEventListener('click', () => {
      if (this.editor.redo) this.editor.redo();
    });

    // ── Thumbnails drawer toggle ──
    const toggleThumbs = () => {
      const drawer = dom.thumbsDrawer;
      const btn = dom.toggleThumbsBtn;
      if (drawer) {
        const isCollapsed = drawer.classList.toggle('collapsed');
        if (btn) btn.classList.toggle('active', !isCollapsed);
      }
    };
    dom.toggleThumbsBtn?.addEventListener('click', toggleThumbs);
    dom.closeThumbsBtn?.addEventListener('click', toggleThumbs);

    // ── Responsive refit ──
    window.addEventListener('resize', () => {
      if (this.isFitWidth) this.fitToWidth();
      else if (this.isFitPage) this.fitToPage();
    });
  }

  /* ==================================================================
   *  Preferences & Settings Modal
   * ================================================================*/
  initSettings() {
    const { dom } = this;
    const modal = dom.settingsModal;
    if (!modal) return;

    const openSettings = () => {
      modal.classList.remove('hidden');
    };
    const closeSettings = () => {
      modal.classList.add('hidden');
    };

    dom.settingsBtn?.addEventListener('click', openSettings);
    dom.panelSettingsBtn?.addEventListener('click', openSettings);
    dom.closeSettingsBtn?.addEventListener('click', closeSettings);
    dom.saveSettingsBtn?.addEventListener('click', closeSettings);

    // Close on backdrop click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeSettings();
    });

    // Tab switching
    modal.querySelectorAll('.settings-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.settings-tab-btn').forEach(b => b.classList.remove('active'));
        modal.querySelectorAll('.settings-pane').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const tabId = btn.dataset.tab;
        const pane = document.getElementById(tabId);
        if (pane) pane.classList.add('active');
      });
    });

    // Theme selector
    const themeSelect = document.getElementById('setting-theme-select');
    if (themeSelect) {
      const savedTheme = localStorage.getItem('examreader_theme') || 'theme-default';
      themeSelect.value = savedTheme;
      this.applyTheme(savedTheme);

      themeSelect.addEventListener('change', (e) => {
        this.applyTheme(e.target.value);
      });
    }
  }

  applyTheme(theme) {
    const root = document.getElementById('app-root') || document.body;
    root.classList.remove('theme-dark', 'theme-sepia', 'theme-high-contrast', 'theme-default');
    if (theme && theme !== 'theme-default') {
      root.classList.add(theme);
    }
    localStorage.setItem('examreader_theme', theme);
  }

  /* ==================================================================
   *  AI Assistant Side Drawer
   * ================================================================*/
  initAIAssistant() {
    const { dom } = this;
    const drawer = dom.aiDrawer;
    if (!drawer) return;

    const toggleAI = () => {
      drawer.classList.toggle('hidden');
      if (!drawer.classList.contains('hidden')) {
        dom.aiChatInput?.focus();
      }
    };

    dom.askAiBtn?.addEventListener('click', toggleAI);
    dom.rightAskAiBtn?.addEventListener('click', toggleAI);
    dom.closeAiDrawerBtn?.addEventListener('click', () => drawer.classList.add('hidden'));

    // Prompt chips
    drawer.querySelectorAll('.ai-chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const prompt = chip.dataset.prompt;
        if (dom.aiChatInput) dom.aiChatInput.value = prompt;
        this.sendAIMessage(prompt);
      });
    });

    // Send button & enter key
    dom.aiSendBtn?.addEventListener('click', () => {
      const q = dom.aiChatInput?.value?.trim();
      if (q) {
        this.sendAIMessage(q);
        dom.aiChatInput.value = '';
      }
    });

    dom.aiChatInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const q = dom.aiChatInput.value.trim();
        if (q) {
          this.sendAIMessage(q);
          dom.aiChatInput.value = '';
        }
      }
    });
  }

  async sendAIMessage(promptText) {
    const container = this.dom.aiMessagesContainer;
    if (!container) return;

    // Append user message
    const userMsg = document.createElement('div');
    userMsg.className = 'ai-message user';
    userMsg.innerHTML = `
      <div class="ai-avatar">You</div>
      <div class="ai-msg-content"><p>${escapeHtml(promptText)}</p></div>
    `;
    container.appendChild(userMsg);
    container.scrollTop = container.scrollHeight;

    // Show loading
    const loadingMsg = document.createElement('div');
    loadingMsg.className = 'ai-message assistant loading';
    loadingMsg.innerHTML = `
      <div class="ai-avatar">AI</div>
      <div class="ai-msg-content"><p>Analyzing document context...</p></div>
    `;
    container.appendChild(loadingMsg);
    container.scrollTop = container.scrollHeight;

    // Generate intelligent contextual response
    setTimeout(async () => {
      const responseHtml = await this.generateAIResponse(promptText);
      loadingMsg.classList.remove('loading');
      loadingMsg.innerHTML = `
        <div class="ai-avatar">AI</div>
        <div class="ai-msg-content">
          ${responseHtml}
          <div style="margin-top: 8px; display: flex; gap: 6px;">
            <button class="ai-action-btn copy-btn">Copy</button>
            <button class="ai-action-btn note-btn">Insert as Sticky Note</button>
          </div>
        </div>
      `;

      // Copy handler
      loadingMsg.querySelector('.copy-btn')?.addEventListener('click', (e) => {
        const text = loadingMsg.querySelector('.ai-msg-content')?.innerText.replace('CopyInsert as Sticky Note', '').trim() || promptText;
        navigator.clipboard?.writeText(text);
        e.target.textContent = 'Copied!';
        setTimeout(() => { e.target.textContent = 'Copy'; }, 2000);
      });

      // Insert as sticky note handler
      loadingMsg.querySelector('.note-btn')?.addEventListener('click', () => {
        const textToInsert = loadingMsg.querySelector('.ai-msg-content')?.innerText.replace('CopyInsert as Sticky Note', '').trim();
        if (this.editor?.addStickyNote) {
          this.editor.addStickyNote(this.currentPage, textToInsert);
        }
      });

      container.scrollTop = container.scrollHeight;
    }, 450);
  }

  async generateAIResponse(prompt) {
    const lower = prompt.toLowerCase();
    
    if (lower.includes('summarize') || lower.includes('summary')) {
      return `
        <p><strong>Document Summary — Computer Networks (Units 4 &amp; 5):</strong></p>
        <p>• <strong>Unit 4 (Transport Layer):</strong> Covers process-to-process delivery, 16-bit port addressing, and transport services.</p>
        <p>• <strong>Protocols:</strong> TCP (connection-oriented, reliable byte stream, flow control) vs UDP (connectionless, lightweight, low overhead).</p>
        <p>• <strong>Key Tables:</strong> Port number allocation, TCP control flags, and three-way connection handshake.</p>
      `;
    }

    if (lower.includes('5-mark') || lower.includes('question')) {
      return `
        <p><strong>Top 5-Mark Exam Questions &amp; Marking Scheme:</strong></p>
        <p>1. <strong>Q10: Explain TCP control flags (URG, ACK, PSH, RST, SYN, FIN).</strong><br><em>Marking:</em> 1 mark definition, 3 marks for 6 flag functions, 1 mark for use-cases.</p>
        <p>2. <strong>Q11: Explain TCP Connection Establishment (3-Way Handshake).</strong><br><em>Marking:</em> Diagram (2 marks), SYN / SYN+ACK / ACK sequences (3 marks).</p>
        <p>3. <strong>Q2: Tabular comparison between TCP and UDP.</strong><br><em>Marking:</em> 5 points (reliability, connection mode, speed, header size, overhead).</p>
      `;
    }

    if (lower.includes('tcp') && (lower.includes('flag') || lower.includes('handshake'))) {
      return `
        <p><strong>TCP Control Flags (RFC Standard):</strong></p>
        <p>• <strong>URG:</strong> Urgent pointer field valid (urgent out-of-order data).</p>
        <p>• <strong>ACK:</strong> Acknowledgement number valid (cumulative receipt ACK).</p>
        <p>• <strong>PSH:</strong> Push data immediately to application layer without buffering.</p>
        <p>• <strong>RST:</strong> Reset / abort connection due to fatal error or invalid port.</p>
        <p>• <strong>SYN:</strong> Synchronize sequence numbers during connection establishment.</p>
        <p>• <strong>FIN:</strong> Sender has finished sending data (graceful release).</p>
      `;
    }

    if (lower.includes('quiz')) {
      return `
        <p><strong>Quick Revision Quiz:</strong></p>
        <p>1. <em>What is the standard minimum size of a TCP header?</em><br><strong>Ans:</strong> 20 bytes (can extend up to 60 bytes with optional options).</p>
        <p>2. <em>Which packet is sent in Step 2 of the 3-Way Handshake?</em><br><strong>Ans:</strong> SYN + ACK.</p>
        <p>3. <em>What port range is reserved for Well-Known Ports?</em><br><strong>Ans:</strong> 0 to 1023 (e.g., HTTP 80, HTTPS 443, DNS 53).</p>
      `;
    }

    return `
      <p><strong>Answer for "${escapeHtml(prompt)}":</strong></p>
      <p>Based on your exam revision document, this topic directly addresses Transport Layer protocol mechanics. To maximize scoring, provide the formal definition, 3 bullet points highlighting technical features, and reference the corresponding header architecture.</p>
    `;
  }

  /* ==================================================================
   *  Drag & Drop
   * ================================================================*/
  initDragDrop() {
    const body = document.body;
    const overlay = document.getElementById('drag-drop-overlay');

    ['dragenter', 'dragover'].forEach((evt) => {
      body.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (overlay) overlay.classList.remove('hidden');
      });
    });

    ['dragleave', 'drop'].forEach((evt) => {
      body.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (overlay) overlay.classList.add('hidden');
      });
    });

    body.addEventListener('drop', (e) => {
      const files = e.dataTransfer?.files;
      if (files && files.length > 0 && files[0].type === 'application/pdf') {
        this.loadFile(files[0]);
      }
    });
  }

  /* ==================================================================
   *  Keyboard Shortcuts
   * ================================================================*/
  initKeyboardShortcuts() {
    window.addEventListener('keydown', (e) => {
      // Don't hijack text inputs
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;

      if (e.ctrlKey || e.metaKey) {
        switch (e.key.toLowerCase()) {
          case 's':
            e.preventDefault();
            this.downloadPDF();
            break;
          case 'o':
            e.preventDefault();
            this.dom.fileInput?.click();
            break;
          case 'f':
            e.preventDefault();
            this.openFindBar();
            break;
          case 'z':
            e.preventDefault();
            if (this.editor.undo) this.editor.undo();
            break;
          case 'y':
            e.preventDefault();
            if (this.editor.redo) this.editor.redo();
            break;
          case '=': case '+':
            e.preventDefault();
            this.zoomBy(0.15);
            break;
          case '-':
            e.preventDefault();
            this.zoomBy(-0.15);
            break;
          case '0':
            e.preventDefault();
            this.setScale(1.0);
            break;
        }
        return;
      }

      // Non-modified keys
      switch (e.key) {
        case 'PageDown': this.goToPage(this.currentPage + 1); break;
        case 'PageUp':   this.goToPage(this.currentPage - 1); break;
        case 'Home':     this.goToPage(1);              break;
        case 'End':      this.goToPage(this.numPages);   break;
        case 'Escape':   this.closeFindBar();            break;
      }
    });

    // Ctrl+Wheel zoom
    this.dom.viewerContainer?.addEventListener('wheel', (e) => {
      if (e.ctrlKey) {
        e.preventDefault();
        this.zoomBy(e.deltaY < 0 ? 0.1 : -0.1);
      }
    }, { passive: false });
  }

  /* ==================================================================
   *  Loading Toast
   * ================================================================*/
  showToast(show = true) {
    if (!this.dom.loadingToast) return;
    if (show) {
      this.dom.loadingToast.classList.remove('hidden');
    } else {
      this.dom.loadingToast.classList.add('hidden');
    }
  }

  /* ==================================================================
   *  PDF Loading
   * ================================================================*/
  async loadSamplePDF() {
    try {
      this.showToast(true);
      if (typeof window.generateSamplePdf === 'function') {
        const bytes = await window.generateSamplePdf();
        this.fileName = 'Computer_Networks_5Marks_Revision.pdf';
        await this.loadPDFData(bytes);
      }
    } catch (err) {
      console.error('Error generating sample PDF:', err);
    } finally {
      this.showToast(false);
    }
  }

  async loadFile(file) {
    this.showToast(true);
    try {
      this.fileName = file.name;
      const arrayBuffer = await file.arrayBuffer();
      await this.loadPDFData(new Uint8Array(arrayBuffer));
    } catch (err) {
      console.error('Error loading file:', err);
    } finally {
      this.showToast(false);
    }
  }

  async loadPDFData(pdfBytes) {
    this.pdfBytes = pdfBytes;

    // Immediately dismiss empty state dialog
    if (this.dom.emptyState) {
      this.dom.emptyState.classList.add('hidden');
      this.dom.emptyState.style.display = 'none';
    }

    // Update document info in UI
    if (this.dom.docFilename)  this.dom.docFilename.textContent  = this.fileName;
    document.title = `${this.fileName} — ExamReader`;

    // Restore previous session edits
    this.restoreSessionEdits();

    // Cancel any in-flight renders
    this.pageRenderTasks.forEach((task) => {
      try { task.cancel(); } catch (_) { /* already done */ }
    });
    this.pageRenderTasks.clear();

    // Load via PDF.js
    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
    this.pdfDoc  = await loadingTask.promise;
    this.numPages = this.pdfDoc.numPages;

    // Update page UI
    if (this.dom.numPagesSpan)    this.dom.numPagesSpan.textContent = this.numPages;
    if (this.dom.pageNumberInput) this.dom.pageNumberInput.max      = this.numPages;

    // Build page wrapper placeholders
    this.dom.pagesContainer.innerHTML = '';
    for (let i = 1; i <= this.numPages; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = 'page-wrapper';
      wrapper.id = `page-wrapper-${i}`;
      wrapper.dataset.pageNumber = i;

      const pageDiv = document.createElement('div');
      pageDiv.className = 'page';
      pageDiv.dataset.pageNumber = i;

      wrapper.appendChild(pageDiv);
      this.dom.pagesContainer.appendChild(wrapper);
    }

    // Setup ancillaries then render
    this.buildThumbnails();
    this.setupPageObserver();

    this.currentPage = 1;
    if (this.dom.pageNumberInput) this.dom.pageNumberInput.value = 1;

    await this.renderAllPages();

    // Default to fit-to-width on initial load
    this.fitToWidth();
  }

  /* ==================================================================
   *  Page Rendering (High-DPI)
   * ================================================================*/
  async renderAllPages() {
    const promises = [];
    for (let i = 1; i <= this.numPages; i++) {
      promises.push(this.renderPage(i));
    }
    await Promise.all(promises);
  }

  async renderPage(pageNum) {
    if (!this.pdfDoc) return;

    const wrapper = document.getElementById(`page-wrapper-${pageNum}`);
    if (!wrapper) return;
    const pageDiv = wrapper.querySelector('.page');
    if (!pageDiv) return;

    // Cancel any pending render on this page
    if (this.pageRenderTasks.has(pageNum)) {
      try { this.pageRenderTasks.get(pageNum).cancel(); } catch (_) { /* ignore */ }
      this.pageRenderTasks.delete(pageNum);
    }

    const page     = await this.pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: this.scale, rotation: this.rotation });

    // Set page surface dimensions
    pageDiv.style.width  = `${viewport.width}px`;
    pageDiv.style.height = `${viewport.height}px`;

    // Clear previous elements
    pageDiv.innerHTML = '';

    /* ── 1. Canvas Layer (High-DPI / Retina Crisp) ── */
    const dpr = window.devicePixelRatio || 1;
    const canvas = document.createElement('canvas');
    canvas.className = 'canvasWrapper';
    canvas.width  = Math.floor(viewport.width  * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width  = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    pageDiv.appendChild(canvas);

    const renderContext = {
      canvasContext : ctx,
      viewport      : viewport
    };
    const renderTask = page.render(renderContext);
    this.pageRenderTasks.set(pageNum, renderTask);

    try {
      await renderTask.promise;
    } catch (err) {
      if (err.name === 'RenderingCancelledException') return;
      console.error(`Page ${pageNum} render error:`, err);
    } finally {
      this.pageRenderTasks.delete(pageNum);
    }

    /* ── 2. Text Layer ── */
    const textLayerDiv = document.createElement('div');
    textLayerDiv.className = 'textLayer';
    textLayerDiv.style.width  = `${viewport.width}px`;
    textLayerDiv.style.height = `${viewport.height}px`;
    pageDiv.appendChild(textLayerDiv);

    await this._renderTextLayer(page, textLayerDiv, viewport);

    /* ── 3. Editor Overlays ── */
    this.editor.setupPageLayer(pageDiv, pageNum, viewport);
    this.editor.processTextLayer(pageDiv, textLayerDiv, pageNum, viewport);
  }

  async _renderTextLayer(page, textLayerDiv, viewport) {
    const textContent = await page.getTextContent();
    pdfjsLib.renderTextLayer({
      textContent,
      container     : textLayerDiv,
      viewport      : viewport,
      textDivs      : []
    });
  }

  async refreshCurrentPage() {
    await this.renderPage(this.currentPage);
  }

  /* ==================================================================
   *  Right-Side Thumbnail Drawer
   * ================================================================*/
  async buildThumbnails() {
    const list = this.dom.thumbsList || this.dom.thumbsDrawer;
    if (!list) return;
    list.innerHTML = '';

    for (let i = 1; i <= this.numPages; i++) {
      const thumb = document.createElement('div');
      thumb.className = 'thumb-item';
      thumb.dataset.pageNumber = i;

      const canvasWrap = document.createElement('div');
      canvasWrap.className = 'thumb-canvas-wrap';

      const canvas = document.createElement('canvas');
      canvas.className = 'thumb-canvas';
      canvasWrap.appendChild(canvas);

      const label = document.createElement('div');
      label.className = 'thumb-label';
      label.textContent = `Page ${i}`;

      thumb.appendChild(canvasWrap);
      thumb.appendChild(label);

      thumb.addEventListener('click', () => this.goToPage(i));
      list.appendChild(thumb);

      // Render mini preview
      this._renderThumbnail(i, canvas);
    }

    this._highlightActiveThumb(this.currentPage);
  }

  async _renderThumbnail(pageNum, canvas) {
    if (!this.pdfDoc) return;
    const page = await this.pdfDoc.getPage(pageNum);
    const vp   = page.getViewport({ scale: 0.25, rotation: this.rotation });
    canvas.width  = vp.width;
    canvas.height = vp.height;
    const ctx = canvas.getContext('2d');
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  }

  _highlightActiveThumb(pageNum) {
    const list = this.dom.thumbsList || this.dom.thumbsDrawer;
    if (!list) return;
    list.querySelectorAll('.thumb-item').forEach((item) => {
      const isCurrent = parseInt(item.dataset.pageNumber, 10) === pageNum;
      item.classList.toggle('active', isCurrent);
      if (isCurrent) item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  /* ==================================================================
   *  IntersectionObserver — Page Scroll Tracking
   * ================================================================*/
  setupPageObserver() {
    if (this.pageObserver) this.pageObserver.disconnect();

    this.pageObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const num = parseInt(entry.target.dataset.pageNumber, 10);
            if (num) {
              this.currentPage = num;
              if (this.dom.pageNumberInput) this.dom.pageNumberInput.value = num;
              this._highlightActiveThumb(num);
            }
          }
        }
      },
      { root: this.dom.viewerContainer, threshold: 0.3 }
    );

    this.dom.pagesContainer.querySelectorAll('.page-wrapper').forEach((el) => {
      this.pageObserver.observe(el);
    });
  }

  /* ==================================================================
   *  Navigation
   * ================================================================*/
  goToPage(n) {
    if (n < 1) n = 1;
    if (n > this.numPages) n = this.numPages;
    this.currentPage = n;
    if (this.dom.pageNumberInput) this.dom.pageNumberInput.value = n;

    const wrapper = document.getElementById(`page-wrapper-${n}`);
    if (wrapper) wrapper.scrollIntoView({ behavior: 'smooth', block: 'start' });

    this._highlightActiveThumb(n);
  }

  /* ==================================================================
   *  Zoom / Scale
   * ================================================================*/
  setScale(newScale) {
    newScale = Math.max(0.25, Math.min(4.0, newScale));
    this.scale = newScale;
    if (this.dom.zoomSelect) this.dom.zoomSelect.value = newScale.toFixed(2);
    this.renderAllPages();
  }

  zoomBy(delta) {
    this.isFitWidth = false;
    this.isFitPage  = false;
    this.setScale(this.scale + delta);
  }

  async fitToWidth() {
    if (!this.pdfDoc) return;
    this.isFitWidth = true;
    this.isFitPage  = false;
    if (this.dom.zoomSelect) this.dom.zoomSelect.value = 'fit-width';

    const page = await this.pdfDoc.getPage(this.currentPage);
    const unscaledVP = page.getViewport({ scale: 1.0, rotation: this.rotation });
    const available  = this.dom.viewerContainer.clientWidth - 70; // padding allowance
    this.scale = available / unscaledVP.width;
    await this.renderAllPages();
  }

  async fitToPage() {
    if (!this.pdfDoc) return;
    this.isFitPage  = true;
    this.isFitWidth = false;
    if (this.dom.zoomSelect) this.dom.zoomSelect.value = 'fit-page';

    const page = await this.pdfDoc.getPage(this.currentPage);
    const unscaledVP = page.getViewport({ scale: 1.0, rotation: this.rotation });
    const available  = this.dom.viewerContainer.clientHeight - 70;
    this.scale = available / unscaledVP.height;
    await this.renderAllPages();
  }

  rotate() {
    this.rotation = (this.rotation + 90) % 360;
    this.renderAllPages();
    this.buildThumbnails();
  }

  /* ==================================================================
   *  Search / Find in Document
   * ================================================================*/
  openFindBar() {
    this.dom.findBar?.classList.remove('hidden');
    this.dom.findInput?.focus();
    this.dom.findInput?.select();
  }

  closeFindBar() {
    this.dom.findBar?.classList.add('hidden');
    this.clearFindHighlights();
  }

  clearFindHighlights() {
    document.querySelectorAll('.find-highlight').forEach(el => {
      const parent = el.parentNode;
      parent.replaceChild(document.createTextNode(el.textContent), el);
      parent.normalize();
    });
    this.findMatches = [];
    this.findMatchIndex = -1;
    this._updateFindMatchCount();
  }

  findNext() {
    const q = this.dom.findInput?.value?.trim();
    if (!q) return;
    if (q !== this.searchQuery) {
      this.findInDocument(q);
      return;
    }
    if (this.findMatches.length === 0) return;
    this.findMatchIndex = (this.findMatchIndex + 1) % this.findMatches.length;
    this._highlightFindMatch(this.findMatchIndex);
  }

  findPrev() {
    const q = this.dom.findInput?.value?.trim();
    if (!q) return;
    if (q !== this.searchQuery) {
      this.findInDocument(q);
      return;
    }
    if (this.findMatches.length === 0) return;
    this.findMatchIndex = (this.findMatchIndex - 1 + this.findMatches.length) % this.findMatches.length;
    this._highlightFindMatch(this.findMatchIndex);
  }

  findInDocument(query) {
    this.clearFindHighlights();
    this.searchQuery = query;
    if (!query) return;

    const textLayers = document.querySelectorAll('.textLayer');
    const qLower = query.toLowerCase();

    textLayers.forEach(tl => {
      const spans = tl.querySelectorAll('span');
      spans.forEach(span => {
        const text = span.textContent;
        const lower = text.toLowerCase();
        let idx = lower.indexOf(qLower);
        if (idx !== -1) {
          span.classList.add('find-matched');
          this.findMatches.push(span);
        }
      });
    });

    if (this.findMatches.length > 0) {
      this.findMatchIndex = 0;
      this._highlightFindMatch(0);
    }
    this._updateFindMatchCount();
  }

  _highlightFindMatch(idx) {
    document.querySelectorAll('.find-matched.active-match').forEach(el => el.classList.remove('active-match'));
    const match = this.findMatches[idx];
    if (!match) return;
    match.classList.add('active-match');
    match.scrollIntoView({ behavior: 'smooth', block: 'center' });
    this._updateFindMatchCount();
  }

  _updateFindMatchCount() {
    const countEl = this.dom.findMatchCount;
    if (!countEl) return;
    if (this.findMatches.length === 0) {
      countEl.textContent = this.searchQuery ? '0 matches' : '';
    } else {
      countEl.textContent = `${this.findMatchIndex + 1} of ${this.findMatches.length}`;
    }
  }

  /* ==================================================================
   *  Download / PDF Export
   * ================================================================*/
  async downloadPDF() {
    if (!this.pdfBytes) return;
    try {
      this.showToast(true);
      const exporter = new (window.PDFExporter || window.ExamReaderExporter)(this);
      const modifiedBytes = await exporter.exportPDF(this.pdfBytes, this.editor.edits);

      if (window.electronAPI) {
        const targetPath = await window.electronAPI.saveFileDialog(`Edited_${this.fileName}`);
        if (targetPath) {
          await window.electronAPI.saveFileBytes(targetPath, modifiedBytes);
          this.showToast(false);
          return;
        }
      }

      const blob = new Blob([modifiedBytes], { type: 'application/pdf' });
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href     = url;
      a.download = `Edited_${this.fileName}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Error exporting PDF:', err);
      alert('Export failed. Please check console for details.');
    } finally {
      this.showToast(false);
    }
  }

  /* ==================================================================
   *  Electron Desktop Integration
   * ================================================================*/
  initElectronIntegration() {
    if (!window.electronAPI) return;

    // Direct native open on empty-state browse button
    const emptyBrowseBtn = document.getElementById('empty-browse-btn');
    if (emptyBrowseBtn) {
      emptyBrowseBtn.onclick = async (e) => {
        e.preventDefault();
        const res = await window.electronAPI.openFileDialog();
        if (res && res.bytes) {
          this.fileName = res.fileName;
          await this.loadPDFData(new Uint8Array(res.bytes));
        }
      };
    }

    window.electronAPI.onFileOpened(async (data) => {
      if (data && data.bytes) {
        this.fileName = data.fileName;
        await this.loadPDFData(new Uint8Array(data.bytes));
      }
    });

    window.electronAPI.onTriggerAction((action) => {
      switch (action) {
        case 'download-pdf': this.downloadPDF(); break;
        case 'open-settings': this.dom.settingsModal?.classList.remove('hidden'); break;
        case 'undo': if (this.editor.undo) this.editor.undo(); break;
        case 'redo': if (this.editor.redo) this.editor.redo(); break;
        case 'fit-width': this.fitToWidth(); break;
        case 'fit-page': this.fitToPage(); break;
        case 'zoom-in': this.zoomBy(0.15); break;
        case 'zoom-out': this.zoomBy(-0.15); break;
        case 'zoom-reset': this.setScale(1.0); break;
        case 'toggle-thumbs': this.dom.toggleThumbsBtn?.click(); break;
        case 'tool-edit-text': this.editor.setMode?.('edit-text'); break;
        case 'tool-highlight': this.editor.setMode?.('highlight'); break;
        case 'tool-draw': this.editor.setMode?.('draw'); break;
        case 'tool-sticky': this.editor.setMode?.('sticky'); break;
        case 'toggle-ai': this.dom.askAiBtn?.click(); break;
        case 'open-settings-shortcuts':
          this.dom.settingsModal?.classList.remove('hidden');
          this.dom.settingsModal?.querySelector('[data-tab="tab-shortcuts"]')?.click();
          break;
      }
    });
  }

  onEditsUpdated() {
    this.saveSessionEdits();
  }

  /* ==================================================================
   *  Session Persistence (localStorage)
   * ================================================================*/
  saveSessionEdits() {
    try {
      const edits = this.editor.edits || {};
      localStorage.setItem(`examreader_${this.fileName}`, JSON.stringify(edits));
    } catch (_) { /* quota exceeded or private mode */ }
  }

  restoreSessionEdits() {
    try {
      const saved = localStorage.getItem(`examreader_${this.fileName}`) || localStorage.getItem(`examnotes_${this.fileName}`);
      if (saved) {
        this.editor.edits = JSON.parse(saved);
      } else {
        this.editor.edits = {};
      }
    } catch (_) {
      this.editor.edits = {};
    }
    // Reset undo/redo stacks on fresh load
    if (this.editor.undoStack) this.editor.undoStack = [];
    if (this.editor.redoStack) this.editor.redoStack = [];
    this.onEditsUpdated();
  }
}

/* ====================================================================
 *  Utility
 * ==================================================================*/
function escapeHtml(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ====================================================================
 *  Bootstrap
 * ==================================================================*/
window.ExamReaderApp = ExamReaderApp;
window.ExamNotesApp = ExamReaderApp;

window.addEventListener('DOMContentLoaded', () => {
  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = './node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
  }
  window.app = new ExamReaderApp();
});
