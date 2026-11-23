/**
 * ExamNotes Pro - Adobe-Grade PDF Live Editor & Study Engine
 * Features:
 * - Intelligent Canvas Color Sampling (auto-detects background and text colors so dark mode PDFs never get ugly white blocks)
 * - Adobe Acrobat Pro In-Place Text Box with corner handles & typography matching
 * - Multi-color Exam Highlighting (Yellow, Green, Red, Blue)
 * - Freehand Pen / Ink Drawing for study notes & diagrams
 * - Student Exam Sticky Notes (collapsible revision callouts)
 * - Clean Auto-Masking & Redaction matching page canvas
 * - Undo / Redo & Local Storage Session Auto-Save
 */

const ColorSampler = {
  /**
   * Sample background color from rendered canvas around a bounding box
   */
  sampleBackground(canvas, x, y, width, height) {
    try {
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;
      const pad = 3;

      // Sample points around the perimeter of the text bounding box
      const pts = [
        { x: x - pad, y: y - pad },
        { x: x + width + pad, y: y - pad },
        { x: x - pad, y: y + height + pad },
        { x: x + width + pad, y: y + height + pad },
        { x: x + width / 2, y: y - pad },
        { x: x + width / 2, y: y + height + pad },
        { x: x - pad, y: y + height / 2 },
        { x: x + width + pad, y: y + height / 2 }
      ];

      let r = 0, g = 0, b = 0, count = 0;
      for (const pt of pts) {
        const px = Math.round(pt.x * dpr);
        const py = Math.round(pt.y * dpr);
        if (px >= 0 && px < canvas.width && py >= 0 && py < canvas.height) {
          const d = ctx.getImageData(px, py, 1, 1).data;
          if (d[3] > 60) {
            r += d[0];
            g += d[1];
            b += d[2];
            count++;
          }
        }
      }

      if (count > 0) {
        return `rgb(${Math.round(r / count)}, ${Math.round(g / count)}, ${Math.round(b / count)})`;
      }
      return '#ffffff';
    } catch (e) {
      return '#ffffff';
    }
  },

  /**
   * Sample text color from rendered canvas inside bounding box
   */
  sampleTextColor(canvas, x, y, width, height, bgStr) {
    try {
      const ctx = canvas.getContext('2d');
      const dpr = window.devicePixelRatio || 1;

      const sx = Math.max(0, Math.round(x * dpr));
      const sy = Math.max(0, Math.round(y * dpr));
      const sw = Math.min(canvas.width - sx, Math.max(1, Math.round(width * dpr)));
      const sh = Math.min(canvas.height - sy, Math.max(1, Math.round(height * dpr)));

      if (sw <= 0 || sh <= 0) return '#000000';

      const imgData = ctx.getImageData(sx, sy, sw, sh).data;
      let bgR = 255, bgG = 255, bgB = 255;
      const m = bgStr.match(/\d+/g);
      if (m && m.length >= 3) {
        bgR = Number(m[0]); bgG = Number(m[1]); bgB = Number(m[2]);
      }

      let maxDiff = -1;
      let bestR = 0, bestG = 0, bestB = 0;

      // Sample pixels inside text box
      const step = Math.max(4, Math.floor(imgData.length / 400) * 4);
      for (let i = 0; i < imgData.length; i += step) {
        if (imgData[i + 3] < 100) continue;
        const diff = Math.abs(imgData[i] - bgR) + Math.abs(imgData[i + 1] - bgG) + Math.abs(imgData[i + 2] - bgB);
        if (diff > maxDiff) {
          maxDiff = diff;
          bestR = imgData[i];
          bestG = imgData[i + 1];
          bestB = imgData[i + 2];
        }
      }

      if (maxDiff > 60) {
        return `rgb(${bestR}, ${bestG}, ${bestB})`;
      }

      // High-contrast fallback
      const lum = (0.299 * bgR + 0.587 * bgG + 0.114 * bgB) / 255;
      return lum < 0.5 ? '#ffffff' : '#000000';
    } catch (e) {
      return '#000000';
    }
  }
};

class ExamNotesEditor {
  constructor(app) {
    this.app = app;
    this.mode = 'view'; // 'view' | 'edit-text' | 'add-text' | 'highlight' | 'draw' | 'sticky' | 'whiteout'
    
    // Primary study color for highlighters / notes
    this.studyColor = '#ffeb3b'; // default yellow
    this.penColor = '#e53935';   // default red ink for notes
    this.penWidth = 2;

    this.edits = {};
    this.undoStack = [];
    this.redoStack = [];

    this.activeEditor = null;
    this.isDrawingInk = false;
    this.currentInkPath = [];

    this.initToolbarEvents();
    this.createFloatingToolbar();
  }

  setMode(newMode) {
    if (this.activeEditor) {
      this.finishEditing();
    }
    this.mode = newMode;
    document.body.setAttribute('data-editor-mode', newMode);

    // Update ribbon tab buttons
    document.querySelectorAll('.ribbon-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === newMode);
    });

    const isEditActive = newMode !== 'view';
    const subbar = document.getElementById('editor-subbar');
    if (subbar) subbar.classList.toggle('visible', isEditActive);

    // Update overlay interactive state across pages
    document.querySelectorAll('.page-edit-overlay').forEach(overlay => {
      overlay.style.pointerEvents = isEditActive ? 'auto' : 'none';
      overlay.setAttribute('data-mode', newMode);
    });

    // Update properties panel
    const propPanel = document.getElementById('adobe-properties-panel');
    if (propPanel) {
      propPanel.classList.toggle('active', newMode === 'edit-text' || !!this.activeEditor);
    }

    if (newMode === 'view') {
      this.hideFloatingToolbar();
    }
  }

  setStudyColor(color) {
    this.studyColor = color;
    document.querySelectorAll('.color-swatch-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.color === color);
    });
  }

  setPenColor(color) {
    this.penColor = color;
    document.querySelectorAll('.pen-swatch-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.color === color);
    });
  }

  initToolbarEvents() {
    // Top Ribbon Mode Tabs
    document.querySelectorAll('.ribbon-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode) this.setMode(mode);
      });
    });

    // Subbar tool buttons
    document.querySelectorAll('.tool-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode) this.setMode(mode);
      });
    });

    // Color Swatches for Highlighters
    document.querySelectorAll('.color-swatch-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setStudyColor(btn.dataset.color);
      });
    });

    // Pen Color Swatches
    document.querySelectorAll('.pen-swatch-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.setPenColor(btn.dataset.color);
      });
    });

    // Undo / Redo
    document.getElementById('btn-undo')?.addEventListener('click', () => this.undo());
    document.getElementById('btn-redo')?.addEventListener('click', () => this.redo());

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') this.finishEditing();
        return;
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) this.redo();
        else this.undo();
        e.preventDefault();
      }
      if (e.ctrlKey && e.key.toLowerCase() === 'y') {
        this.redo();
        e.preventDefault();
      }
    });
  }

  createFloatingToolbar() {
    let tb = document.getElementById('floating-edit-toolbar');
    if (!tb) {
      tb = document.createElement('div');
      tb.id = 'floating-edit-toolbar';
      tb.className = 'floating-toolbar hidden';
      tb.innerHTML = `
        <div class="toolbar-group">
          <select id="ft-font-family" class="ft-select" title="Font Family">
            <option value="Helvetica, Arial, sans-serif">Helvetica / Arial</option>
            <option value="'Times New Roman', Times, serif">Times New Roman</option>
            <option value="'Courier New', Courier, monospace">Courier Code</option>
          </select>
          <div class="ft-size-stepper">
            <button id="ft-font-dec" class="ft-btn" title="Decrease Size">-</button>
            <input type="number" id="ft-font-size" value="12" min="6" max="96" class="ft-input-size">
            <button id="ft-font-inc" class="ft-btn" title="Increase Size">+</button>
          </div>
        </div>
        <div class="toolbar-divider"></div>
        <div class="toolbar-group">
          <button id="ft-bold" class="ft-btn-toggle" title="Bold (Ctrl+B)"><b>B</b></button>
          <button id="ft-italic" class="ft-btn-toggle" title="Italic (Ctrl+I)"><i>I</i></button>
          <div class="ft-color-picker-wrap" title="Text Color">
            <input type="color" id="ft-color" value="#ffffff" class="ft-color-input">
            <span class="ft-color-swatch" id="ft-color-swatch" style="background-color: #ffffff;"></span>
          </div>
          <div class="ft-mask-toggle" title="Auto Mask Underlying Canvas">
            <label class="ft-mask-label">
              <input type="checkbox" id="ft-mask-chk" checked>
              <span>Auto Mask</span>
            </label>
          </div>
        </div>
        <div class="toolbar-divider"></div>
        <div class="toolbar-group">
          <button id="ft-delete" class="ft-btn-danger" title="Erase Text Block">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18m-2 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6"/></svg>
          </button>
          <button id="ft-reset" class="ft-btn" title="Restore Original Text">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8m0-5v5h5"/></svg>
          </button>
          <button id="ft-done" class="ft-btn-primary" title="Commit (Enter)">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
          </button>
        </div>
      `;
      document.body.appendChild(tb);

      // Event listeners for floating toolbar
      tb.querySelector('#ft-font-family').addEventListener('change', (e) => {
        if (!this.activeEditor) return;
        this.activeEditor.item.fontFamily = e.target.value;
        this.activeEditor.inputEl.style.fontFamily = e.target.value;
        this.syncWithPropertiesPanel(this.activeEditor.item);
      });

      const sizeInput = tb.querySelector('#ft-font-size');
      sizeInput.addEventListener('change', () => {
        if (!this.activeEditor) return;
        const s = parseInt(sizeInput.value, 10) || 12;
        this.activeEditor.item.fontSize = s;
        this.activeEditor.inputEl.style.fontSize = `${s * this.activeEditor.viewportScale}px`;
        this.syncWithPropertiesPanel(this.activeEditor.item);
      });

      tb.querySelector('#ft-font-dec').addEventListener('click', () => {
        sizeInput.value = Math.max(6, (parseInt(sizeInput.value, 10) || 12) - 1);
        sizeInput.dispatchEvent(new Event('change'));
      });
      tb.querySelector('#ft-font-inc').addEventListener('click', () => {
        sizeInput.value = Math.min(96, (parseInt(sizeInput.value, 10) || 12) + 1);
        sizeInput.dispatchEvent(new Event('change'));
      });

      const boldBtn = tb.querySelector('#ft-bold');
      boldBtn.addEventListener('click', () => {
        if (!this.activeEditor) return;
        this.activeEditor.item.bold = !this.activeEditor.item.bold;
        boldBtn.classList.toggle('active', this.activeEditor.item.bold);
        this.activeEditor.inputEl.style.fontWeight = this.activeEditor.item.bold ? 'bold' : 'normal';
        this.syncWithPropertiesPanel(this.activeEditor.item);
      });

      const italicBtn = tb.querySelector('#ft-italic');
      italicBtn.addEventListener('click', () => {
        if (!this.activeEditor) return;
        this.activeEditor.item.italic = !this.activeEditor.item.italic;
        italicBtn.classList.toggle('active', this.activeEditor.item.italic);
        this.activeEditor.inputEl.style.fontStyle = this.activeEditor.item.italic ? 'italic' : 'normal';
        this.syncWithPropertiesPanel(this.activeEditor.item);
      });

      const colorInput = tb.querySelector('#ft-color');
      const colorSwatch = tb.querySelector('#ft-color-swatch');
      colorInput.addEventListener('input', (e) => {
        if (!this.activeEditor) return;
        const c = e.target.value;
        colorSwatch.style.backgroundColor = c;
        this.activeEditor.item.color = c;
        this.activeEditor.inputEl.style.color = c;
        this.syncWithPropertiesPanel(this.activeEditor.item);
      });

      const maskChk = tb.querySelector('#ft-mask-chk');
      maskChk.addEventListener('change', (e) => {
        if (!this.activeEditor) return;
        const autoBg = this.activeEditor.item.detectedBg || '#ffffff';
        this.activeEditor.item.maskBg = e.target.checked ? autoBg : 'none';
        this.activeEditor.inputEl.style.backgroundColor = e.target.checked ? autoBg : 'transparent';
      });

      tb.querySelector('#ft-delete').addEventListener('click', () => {
        if (!this.activeEditor) return;
        this.activeEditor.inputEl.value = '';
        this.activeEditor.item.newText = '';
        this.finishEditing();
      });

      tb.querySelector('#ft-reset').addEventListener('click', () => {
        if (!this.activeEditor) return;
        this.revertItem(this.activeEditor.item);
        this.finishEditing();
      });

      tb.querySelector('#ft-done').addEventListener('click', () => {
        this.finishEditing();
      });
    }
    this.floatingToolbar = tb;
  }

  showFloatingToolbar(anchorRect) {
    if (!this.floatingToolbar) return;
    this.floatingToolbar.classList.remove('hidden');

    const tbWidth = this.floatingToolbar.offsetWidth || 380;
    const tbHeight = this.floatingToolbar.offsetHeight || 44;

    let left = anchorRect.left + (anchorRect.width / 2) - (tbWidth / 2);
    let top = anchorRect.top - tbHeight - 12;

    if (top < 65) top = anchorRect.bottom + 10;
    if (left < 10) left = 10;
    if (left + tbWidth > window.innerWidth - 10) {
      left = window.innerWidth - tbWidth - 10;
    }

    this.floatingToolbar.style.left = `${left}px`;
    this.floatingToolbar.style.top = `${top}px`;
  }

  hideFloatingToolbar() {
    if (this.floatingToolbar) {
      this.floatingToolbar.classList.add('hidden');
    }
  }

  updateFloatingToolbarValues(item) {
    if (!this.floatingToolbar || !item) return;
    const tb = this.floatingToolbar;
    tb.querySelector('#ft-font-size').value = Math.round(item.fontSize || 12);
    tb.querySelector('#ft-bold').classList.toggle('active', !!item.bold);
    tb.querySelector('#ft-italic').classList.toggle('active', !!item.italic);

    const col = item.color || '#ffffff';
    tb.querySelector('#ft-color').value = col.startsWith('#') ? col : '#ffffff';
    tb.querySelector('#ft-color-swatch').style.backgroundColor = col;
    tb.querySelector('#ft-mask-chk').checked = item.maskBg !== 'none';

    this.syncWithPropertiesPanel(item);
  }

  syncWithPropertiesPanel(item) {
    const propPanel = document.getElementById('adobe-properties-panel');
    if (!propPanel || !item) return;

    propPanel.classList.add('active');
    const pSize = document.getElementById('prop-font-size');
    if (pSize) pSize.value = Math.round(item.fontSize || 12);

    const pColor = document.getElementById('prop-text-color');
    if (pColor && item.color) pColor.value = item.color.startsWith('#') ? item.color : '#ffffff';

    const pBold = document.getElementById('prop-bold-btn');
    if (pBold) pBold.classList.toggle('active', !!item.bold);

    const pItalic = document.getElementById('prop-italic-btn');
    if (pItalic) pItalic.classList.toggle('active', !!item.italic);

    const pFamily = document.getElementById('prop-font-family');
    if (pFamily && item.fontFamily) pFamily.value = item.fontFamily;
  }

  /**
   * Set up page layer and canvas event listeners
   */
  setupPageLayer(pageDiv, pageNum, viewport) {
    let overlay = pageDiv.querySelector('.page-edit-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.className = 'page-edit-overlay';
      pageDiv.appendChild(overlay);
    }

    overlay.style.width = `${viewport.width}px`;
    overlay.style.height = `${viewport.height}px`;
    overlay.style.pointerEvents = this.mode !== 'view' ? 'auto' : 'none';
    overlay.setAttribute('data-mode', this.mode);
    overlay.dataset.pageNum = pageNum;

    // Ink Drawing Canvas for this page
    let inkCanvas = pageDiv.querySelector('.page-ink-canvas');
    if (!inkCanvas) {
      inkCanvas = document.createElement('canvas');
      inkCanvas.className = 'page-ink-canvas';
      pageDiv.appendChild(inkCanvas);
    }
    const dpr = window.devicePixelRatio || 1;
    inkCanvas.width = Math.floor(viewport.width * dpr);
    inkCanvas.height = Math.floor(viewport.height * dpr);
    inkCanvas.style.width = `${viewport.width}px`;
    inkCanvas.style.height = `${viewport.height}px`;

    // Attach drawing listeners
    this.attachOverlayDrawingEvents(overlay, inkCanvas, pageNum, viewport);

    // Re-render existing committed edits
    this.renderCommittedEdits(overlay, inkCanvas, pageNum, viewport);
  }

  /**
   * Extract and process text items from PDF.js text layer with Color Sampling
   */
  processTextLayer(pageDiv, textLayerDiv, pageNum, viewport) {
    const overlay = pageDiv.querySelector('.page-edit-overlay');
    const mainCanvas = pageDiv.querySelector('canvas:not(.page-ink-canvas)');
    if (!overlay || !mainCanvas) return;

    const spans = Array.from(textLayerDiv.querySelectorAll('span'));
    if (!spans.length) return;

    const lines = this.groupSpansIntoLines(spans, pageDiv, viewport);

    lines.forEach(line => {
      // Intelligently sample background and text colors directly from the rendered canvas!
      const sampledBg = ColorSampler.sampleBackground(
        mainCanvas,
        line.viewportLeft,
        line.viewportTop,
        line.viewportWidth,
        line.viewportHeight
      );

      const sampledText = ColorSampler.sampleTextColor(
        mainCanvas,
        line.viewportLeft,
        line.viewportTop,
        line.viewportWidth,
        line.viewportHeight,
        sampledBg
      );

      line.sampledBg = sampledBg;
      line.sampledText = sampledText;

      const existingEdit = (this.edits[pageNum] || []).find(e => e.id === line.id);

      const box = document.createElement('div');
      box.className = 'text-edit-block';
      box.dataset.id = line.id;
      box.dataset.pageNum = pageNum;
      box.title = "Click to edit text live (ExamNotes Adobe Engine)";

      box.style.left = `${line.viewportLeft}px`;
      box.style.top = `${line.viewportTop}px`;
      box.style.width = `${line.viewportWidth}px`;
      box.style.height = `${line.viewportHeight}px`;

      if (existingEdit) {
        this.applyEditStylesToBlock(box, existingEdit, viewport.scale);
      }

      box.addEventListener('click', (e) => {
        if (this.mode === 'edit-text') {
          e.stopPropagation();
          this.startInlineEditing(box, line, pageNum, viewport, mainCanvas);
        }
      });

      overlay.appendChild(box);
    });
  }

  groupSpansIntoLines(spans, pageDiv, viewport) {
    const pageRect = pageDiv.getBoundingClientRect();
    const rawItems = [];

    spans.forEach((span) => {
      const text = span.textContent;
      if (!text || !text.trim()) return;

      const rect = span.getBoundingClientRect();
      const left = rect.left - pageRect.left;
      const top = rect.top - pageRect.top;
      const width = rect.width;
      const height = rect.height;

      const computed = window.getComputedStyle(span);
      const fontSizePx = parseFloat(computed.fontSize) || (height * 0.85);
      const rawFamily = computed.fontFamily || 'Inter, sans-serif';
      let cleanFamily = rawFamily;
      if (!cleanFamily.includes('Inter') && !cleanFamily.includes('sans-serif') && !cleanFamily.includes('serif')) {
        cleanFamily = `${rawFamily}, Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      }
      const rawWeight = computed.fontWeight;
      const isBold = rawWeight === 'bold' || parseInt(rawWeight, 10) >= 600;
      const isItalic = computed.fontStyle === 'italic';
      const letterSpacing = computed.letterSpacing !== 'normal' ? computed.letterSpacing : 'normal';
      const lineHeight = computed.lineHeight !== 'normal' ? computed.lineHeight : `${Math.round(height)}px`;

      rawItems.push({
        span,
        text,
        left,
        top,
        width,
        height,
        fontSizePx,
        fontFamily: cleanFamily,
        fontWeight: isBold ? 'bold' : 'normal',
        fontStyle: isItalic ? 'italic' : 'normal',
        letterSpacing,
        lineHeight
      });
    });

    rawItems.sort((a, b) => {
      if (Math.abs(a.top - b.top) > 4) return a.top - b.top;
      return a.left - b.left;
    });

    const lines = [];
    let currentLine = null;

    rawItems.forEach(item => {
      if (!currentLine) {
        currentLine = { ...item, spans: [item.span], parts: [item.text] };
        return;
      }

      const sameLine = Math.abs(item.top - currentLine.top) < 4;
      const closeGap = (item.left - (currentLine.left + currentLine.width)) < 15;

      if (sameLine && closeGap) {
        const newRight = Math.max(currentLine.left + currentLine.width, item.left + item.width);
        currentLine.width = newRight - currentLine.left;
        currentLine.height = Math.max(currentLine.height, item.height);
        currentLine.parts.push(item.text);
        currentLine.spans.push(item.span);
      } else {
        lines.push(currentLine);
        currentLine = { ...item, spans: [item.span], parts: [item.text] };
      }
    });

    if (currentLine) lines.push(currentLine);

    return lines.map((l, i) => {
      const fullText = l.parts.join('');
      const [pdfX, pdfY] = viewport.convertToPdfPoint(l.left, l.top + l.height);
      const [pdfX2, pdfY2] = viewport.convertToPdfPoint(l.left + l.width, l.top);
      const pdfWidth = Math.abs(pdfX2 - pdfX);
      const pdfHeight = Math.abs(pdfY2 - pdfY);
      const pdfFontSize = (l.fontSizePx / viewport.scale);

      const id = `line_p${viewport.pageNum || 1}_${i}_${Math.round(pdfX)}_${Math.round(pdfY)}`;

      return {
        id,
        text: fullText,
        viewportLeft: l.left,
        viewportTop: l.top,
        viewportWidth: Math.max(l.width, 10),
        viewportHeight: Math.max(l.height, 12),
        pdfX,
        pdfY,
        pdfWidth,
        pdfHeight,
        fontSizePx: l.fontSizePx,
        pdfFontSize,
        fontFamily: l.fontFamily,
        fontWeight: l.fontWeight,
        fontStyle: l.fontStyle,
        lineHeight: l.lineHeight,
        letterSpacing: l.letterSpacing,
        spans: l.spans
      };
    });
  }

  /**
   * Start in-place live text editing with Adobe-Grade Frame & Auto Color Match
   */
  startInlineEditing(boxEl, lineData, pageNum, viewport, mainCanvas) {
    if (this.activeEditor) {
      this.finishEditing();
    }

    if (lineData.spans) {
      lineData.spans.forEach(s => s.style.visibility = 'hidden');
    }

    let editItem = (this.edits[pageNum] || []).find(e => e.id === lineData.id);
    if (!editItem) {
      editItem = {
        id: lineData.id,
        type: 'text_edit',
        pageNum,
        originalText: lineData.text,
        newText: lineData.text,
        pdfX: lineData.pdfX,
        pdfY: lineData.pdfY,
        pdfWidth: lineData.pdfWidth,
        pdfHeight: lineData.pdfHeight,
        fontSize: lineData.pdfFontSize || 12,
        fontFamily: lineData.fontFamily || 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        lineHeight: lineData.lineHeight,
        letterSpacing: lineData.letterSpacing,
        // KEY FIX: Use intelligently sampled colors so dark PDFs never get whiteout blocks!
        color: lineData.sampledText || '#ffffff',
        maskBg: lineData.sampledBg || '#0f141f',
        detectedBg: lineData.sampledBg || '#0f141f',
        bold: lineData.fontWeight === 'bold' || parseInt(lineData.fontWeight, 10) >= 600,
        italic: lineData.fontStyle === 'italic'
      };
    }

    boxEl.classList.add('editing');
    boxEl.innerHTML = '';

    // Adobe Acrobat-style corner anchor points
    const handleTL = document.createElement('div'); handleTL.className = 'adobe-handle tl';
    const handleTR = document.createElement('div'); handleTR.className = 'adobe-handle tr';
    const handleBL = document.createElement('div'); handleBL.className = 'adobe-handle bl';
    const handleBR = document.createElement('div'); handleBR.className = 'adobe-handle br';
    boxEl.appendChild(handleTL); boxEl.appendChild(handleTR);
    boxEl.appendChild(handleBL); boxEl.appendChild(handleBR);

    const input = document.createElement('textarea');
    input.className = 'inline-text-editor';
    input.value = editItem.newText;
    input.rows = 1;

    // Apply exact typography and matching sampled background
    input.style.fontFamily = editItem.fontFamily;
    input.style.fontSize = `${editItem.fontSize * viewport.scale}px`;
    input.style.fontWeight = editItem.bold ? 'bold' : 'normal';
    input.style.fontStyle = editItem.italic ? 'italic' : 'normal';
    input.style.color = editItem.color;
    input.style.backgroundColor = editItem.maskBg === 'none' ? 'transparent' : editItem.maskBg;
    input.style.lineHeight = editItem.lineHeight || `${Math.round(lineData.viewportHeight)}px`;
    input.style.letterSpacing = editItem.letterSpacing || 'normal';
    input.style.padding = '0 2px';
    input.style.boxSizing = 'border-box';

    boxEl.appendChild(input);

    const autoResize = () => {
      input.style.height = 'auto';
      input.style.height = `${Math.max(boxEl.offsetHeight, input.scrollHeight)}px`;
      if (input.scrollWidth > boxEl.offsetWidth) {
        boxEl.style.width = `${input.scrollWidth + 12}px`;
      }
    };

    input.addEventListener('input', () => {
      editItem.newText = input.value;
      autoResize();
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.finishEditing();
      }
      if (e.key === 'Escape') this.finishEditing();
    });

    this.activeEditor = {
      boxEl,
      inputEl: input,
      item: editItem,
      lineData,
      pageNum,
      viewportScale: viewport.scale,
      mainCanvas
    };

    setTimeout(() => {
      input.focus();
      input.select();
      autoResize();
      this.updateFloatingToolbarValues(editItem);
      this.showFloatingToolbar(boxEl.getBoundingClientRect());
    }, 10);
  }

  finishEditing() {
    if (!this.activeEditor) return;

    const { boxEl, inputEl, item, pageNum, viewportScale } = this.activeEditor;
    item.newText = inputEl.value;

    boxEl.classList.remove('editing');
    boxEl.innerHTML = '';

    const hasChanges = (item.newText !== item.originalText) ||
      item.maskBg !== 'none' ||
      item.bold ||
      item.italic ||
      item.color !== '#ffffff';

    if (hasChanges) {
      if (!this.edits[pageNum]) this.edits[pageNum] = [];
      const existingIdx = this.edits[pageNum].findIndex(e => e.id === item.id);
      if (existingIdx >= 0) {
        this.edits[pageNum][existingIdx] = item;
      } else {
        this.edits[pageNum].push(item);
      }

      this.undoStack.push({ action: 'edit_text', item: { ...item } });
      this.redoStack = [];

      this.applyEditStylesToBlock(boxEl, item, viewportScale);
      this.app.onEditsUpdated();
    } else {
      if (this.activeEditor.lineData?.spans) {
        this.activeEditor.lineData.spans.forEach(s => s.style.visibility = 'visible');
      }
    }

    this.activeEditor = null;
    this.hideFloatingToolbar();
  }

  applyEditStylesToBlock(boxEl, item, scale = 1) {
    boxEl.classList.add('has-edit');
    boxEl.innerHTML = '';

    const contentDiv = document.createElement('div');
    contentDiv.className = 'edit-content-rendered';
    contentDiv.textContent = item.newText;
    contentDiv.style.fontFamily = item.fontFamily;
    contentDiv.style.fontSize = `${item.fontSize * scale}px`;
    contentDiv.style.fontWeight = item.bold ? 'bold' : 'normal';
    contentDiv.style.fontStyle = item.italic ? 'italic' : 'normal';
    contentDiv.style.color = item.color;
    contentDiv.style.backgroundColor = item.maskBg === 'none' ? 'transparent' : item.maskBg;

    boxEl.appendChild(contentDiv);
  }

  revertItem(item) {
    if (!item) return;
    const pageNum = item.pageNum;
    if (this.edits[pageNum]) {
      this.edits[pageNum] = this.edits[pageNum].filter(e => e.id !== item.id);
    }
    const pageEl = document.querySelector(`.page[data-page-number="${pageNum}"]`);
    if (pageEl) {
      const box = pageEl.querySelector(`[data-id="${item.id}"]`);
      if (box) {
        box.classList.remove('has-edit');
        box.innerHTML = '';
      }
      const textLayer = pageEl.querySelector('.textLayer');
      if (textLayer) {
        textLayer.querySelectorAll('span').forEach(s => s.style.visibility = 'visible');
      }
    }
    this.app.onEditsUpdated();
  }

  renderCommittedEdits(overlay, inkCanvas, pageNum, viewport) {
    const pageEdits = this.edits[pageNum] || [];
    const ctx = inkCanvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    ctx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);

    pageEdits.forEach(item => {
      if (item.type === 'whiteout') {
        this.renderWhiteoutBlock(overlay, item, viewport);
      } else if (item.type === 'highlight') {
        this.renderHighlightBlock(overlay, item, viewport);
      } else if (item.type === 'text_add') {
        this.renderAddedTextBlock(overlay, item, viewport);
      } else if (item.type === 'sticky') {
        this.renderStickyNoteBlock(overlay, item, viewport);
      } else if (item.type === 'ink_stroke') {
        this.renderInkStroke(ctx, item, viewport, dpr);
      }
    });
  }

  attachOverlayDrawingEvents(overlay, inkCanvas, pageNum, viewport) {
    let startX = 0, startY = 0;
    let isDrawing = false;
    let tempBox = null;
    const dpr = window.devicePixelRatio || 1;

    overlay.addEventListener('mousedown', (e) => {
      if (this.mode === 'view' || this.mode === 'edit-text') return;
      if (e.target.closest('.text-edit-block') || e.target.closest('.interactive-item')) return;

      const rect = overlay.getBoundingClientRect();
      startX = e.clientX - rect.left;
      startY = e.clientY - rect.top;

      if (this.mode === 'add-text') {
        this.createNewTextBox(overlay, pageNum, viewport, startX, startY);
        return;
      }

      if (this.mode === 'sticky') {
        this.createNewStickyNote(overlay, pageNum, viewport, startX, startY);
        return;
      }

      if (this.mode === 'draw') {
        this.isDrawingInk = true;
        this.currentInkPath = [{ x: startX, y: startY }];
        const ctx = inkCanvas.getContext('2d');
        ctx.beginPath();
        ctx.moveTo(startX * dpr, startY * dpr);
        ctx.strokeStyle = this.penColor;
        ctx.lineWidth = this.penWidth * dpr;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        return;
      }

      isDrawing = true;
      tempBox = document.createElement('div');
      tempBox.className = this.mode === 'whiteout' ? 'temp-whiteout' : 'temp-highlight';
      if (this.mode === 'highlight') {
        tempBox.style.backgroundColor = this.studyColor;
        tempBox.style.opacity = '0.4';
      }
      tempBox.style.left = `${startX}px`;
      tempBox.style.top = `${startY}px`;
      overlay.appendChild(tempBox);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isDrawingInk) {
        const rect = overlay.getBoundingClientRect();
        const curX = e.clientX - rect.left;
        const curY = e.clientY - rect.top;
        this.currentInkPath.push({ x: curX, y: curY });

        const ctx = inkCanvas.getContext('2d');
        ctx.lineTo(curX * dpr, curY * dpr);
        ctx.stroke();
        return;
      }

      if (!isDrawing || !tempBox) return;
      const rect = overlay.getBoundingClientRect();
      const currentX = Math.max(0, Math.min(e.clientX - rect.left, rect.width));
      const currentY = Math.max(0, Math.min(e.clientY - rect.top, rect.height));

      const left = Math.min(startX, currentX);
      const top = Math.min(startY, currentY);
      const width = Math.abs(currentX - startX);
      const height = Math.abs(currentY - startY);

      tempBox.style.left = `${left}px`;
      tempBox.style.top = `${top}px`;
      tempBox.style.width = `${width}px`;
      tempBox.style.height = `${height}px`;
    });

    window.addEventListener('mouseup', () => {
      if (this.isDrawingInk) {
        this.isDrawingInk = false;
        if (this.currentInkPath.length > 2) {
          const newItem = {
            id: `ink_${Date.now()}`,
            type: 'ink_stroke',
            pageNum,
            color: this.penColor,
            width: this.penWidth,
            points: [...this.currentInkPath]
          };
          if (!this.edits[pageNum]) this.edits[pageNum] = [];
          this.edits[pageNum].push(newItem);
          this.undoStack.push({ action: 'draw_ink', item: newItem });
          this.app.onEditsUpdated();
        }
        this.currentInkPath = [];
        return;
      }

      if (!isDrawing || !tempBox) return;
      isDrawing = false;

      const left = parseFloat(tempBox.style.left);
      const top = parseFloat(tempBox.style.top);
      const width = parseFloat(tempBox.style.width);
      const height = parseFloat(tempBox.style.height);

      tempBox.remove();
      tempBox = null;

      if (width < 6 || height < 6) return;

      const [pdfX, pdfY] = viewport.convertToPdfPoint(left, top + height);
      const [pdfX2, pdfY2] = viewport.convertToPdfPoint(left + width, top);
      const pdfWidth = Math.abs(pdfX2 - pdfX);
      const pdfHeight = Math.abs(pdfY2 - pdfY);

      // Auto-sample background for clean erase/whiteout
      const mainCanvas = overlay.closest('.page').querySelector('canvas:not(.page-ink-canvas)');
      const autoBg = ColorSampler.sampleBackground(mainCanvas, left, top, width, height);

      const newItem = {
        id: `shape_${Date.now()}_${Math.round(Math.random() * 1000)}`,
        type: this.mode === 'whiteout' ? 'whiteout' : 'highlight',
        pageNum,
        pdfX,
        pdfY,
        pdfWidth,
        pdfHeight,
        color: this.mode === 'whiteout' ? autoBg : this.studyColor,
        opacity: this.mode === 'whiteout' ? 1 : 0.38
      };

      if (!this.edits[pageNum]) this.edits[pageNum] = [];
      this.edits[pageNum].push(newItem);

      this.undoStack.push({ action: 'add_shape', item: newItem });
      this.redoStack = [];

      if (newItem.type === 'whiteout') {
        this.renderWhiteoutBlock(overlay, newItem, viewport);
      } else {
        this.renderHighlightBlock(overlay, newItem, viewport);
      }

      this.app.onEditsUpdated();
    });
  }

  renderInkStroke(ctx, item, viewport, dpr) {
    if (!item.points || item.points.length < 2) return;
    ctx.beginPath();
    ctx.strokeStyle = item.color || '#e53935';
    ctx.lineWidth = (item.width || 2) * dpr;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.moveTo(item.points[0].x * dpr, item.points[0].y * dpr);
    for (let i = 1; i < item.points.length; i++) {
      ctx.lineTo(item.points[i].x * dpr, item.points[i].y * dpr);
    }
    ctx.stroke();
  }

  createNewStickyNote(overlay, pageNum, viewport, x, y) {
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y + 20);
    const newItem = {
      id: `sticky_${Date.now()}`,
      type: 'sticky',
      pageNum,
      title: 'Exam Note',
      content: 'Important formula / key point for 5 marks!',
      color: '#fff9c4', // yellow note
      pdfX,
      pdfY
    };

    if (!this.edits[pageNum]) this.edits[pageNum] = [];
    this.edits[pageNum].push(newItem);

    this.undoStack.push({ action: 'add_sticky', item: newItem });
    this.redoStack = [];

    this.renderStickyNoteBlock(overlay, newItem, viewport);
    this.app.onEditsUpdated();
  }

  renderStickyNoteBlock(overlay, item, viewport) {
    const [x, y] = viewport.convertToViewportPoint(item.pdfX, item.pdfY);

    const el = document.createElement('div');
    el.className = 'interactive-item sticky-note-card';
    el.dataset.id = item.id;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.backgroundColor = item.color || '#fff9c4';

    el.innerHTML = `
      <div class="sticky-header">
        <span class="sticky-icon">📌</span>
        <input class="sticky-title-input" value="${escapeHtml(item.title || 'Exam Note')}">
        <button class="sticky-del-btn" title="Delete Note">×</button>
      </div>
      <textarea class="sticky-body-input" rows="3">${escapeHtml(item.content || '')}</textarea>
    `;

    const titleInput = el.querySelector('.sticky-title-input');
    const bodyInput = el.querySelector('.sticky-body-input');

    titleInput.addEventListener('input', () => {
      item.title = titleInput.value;
      this.app.onEditsUpdated();
    });

    bodyInput.addEventListener('input', () => {
      item.content = bodyInput.value;
      this.app.onEditsUpdated();
    });

    el.querySelector('.sticky-del-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      this.deleteEditItem(item);
      el.remove();
    });

    overlay.appendChild(el);
    return el;
  }

  createNewTextBox(overlay, pageNum, viewport, x, y) {
    const [pdfX, pdfY] = viewport.convertToPdfPoint(x, y + 20);
    const mainCanvas = overlay.closest('.page').querySelector('canvas:not(.page-ink-canvas)');
    const sampledBg = ColorSampler.sampleBackground(mainCanvas, x, y, 100, 24);
    const sampledText = ColorSampler.sampleTextColor(mainCanvas, x, y, 100, 24, sampledBg);

    const newItem = {
      id: `text_add_${Date.now()}`,
      type: 'text_add',
      pageNum,
      text: 'Type exam note here',
      pdfX,
      pdfY,
      fontSize: 12,
      fontFamily: 'Helvetica, Arial, sans-serif',
      color: sampledText,
      bgColor: 'transparent',
      bold: false,
      italic: false
    };

    if (!this.edits[pageNum]) this.edits[pageNum] = [];
    this.edits[pageNum].push(newItem);

    this.undoStack.push({ action: 'add_text_item', item: newItem });
    this.redoStack = [];

    const itemEl = this.renderAddedTextBlock(overlay, newItem, viewport);
    this.app.onEditsUpdated();

    setTimeout(() => itemEl.click(), 20);
  }

  renderWhiteoutBlock(overlay, item, viewport) {
    const [x, y1] = viewport.convertToViewportPoint(item.pdfX, item.pdfY + item.pdfHeight);
    const [x2, y2] = viewport.convertToViewportPoint(item.pdfX + item.pdfWidth, item.pdfY);

    const el = document.createElement('div');
    el.className = 'interactive-item whiteout-item';
    el.dataset.id = item.id;
    el.style.left = `${Math.min(x, x2)}px`;
    el.style.top = `${Math.min(y1, y2)}px`;
    el.style.width = `${Math.abs(x2 - x)}px`;
    el.style.height = `${Math.abs(y2 - y1)}px`;
    el.style.backgroundColor = item.color || '#0f141f';

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'item-del-btn';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = 'Remove mask';
    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      this.deleteEditItem(item);
      el.remove();
    };
    el.appendChild(deleteBtn);

    overlay.appendChild(el);
    return el;
  }

  renderHighlightBlock(overlay, item, viewport) {
    const [x, y1] = viewport.convertToViewportPoint(item.pdfX, item.pdfY + item.pdfHeight);
    const [x2, y2] = viewport.convertToViewportPoint(item.pdfX + item.pdfWidth, item.pdfY);

    const el = document.createElement('div');
    el.className = 'interactive-item highlight-item';
    el.dataset.id = item.id;
    el.style.left = `${Math.min(x, x2)}px`;
    el.style.top = `${Math.min(y1, y2)}px`;
    el.style.width = `${Math.abs(x2 - x)}px`;
    el.style.height = `${Math.abs(y2 - y1)}px`;
    el.style.backgroundColor = item.color || '#ffeb3b';
    el.style.opacity = item.opacity || 0.38;

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'item-del-btn';
    deleteBtn.innerHTML = '×';
    deleteBtn.title = 'Remove highlight';
    deleteBtn.onclick = (e) => {
      e.stopPropagation();
      this.deleteEditItem(item);
      el.remove();
    };
    el.appendChild(deleteBtn);

    overlay.appendChild(el);
    return el;
  }

  renderAddedTextBlock(overlay, item, viewport) {
    const [x, y] = viewport.convertToViewportPoint(item.pdfX, item.pdfY);

    const el = document.createElement('div');
    el.className = 'interactive-item added-text-item';
    el.dataset.id = item.id;
    el.style.left = `${x}px`;
    el.style.top = `${y - (item.fontSize * viewport.scale * 1.2)}px`;
    el.style.fontSize = `${item.fontSize * viewport.scale}px`;
    el.style.fontFamily = item.fontFamily;
    el.style.color = item.color;
    el.style.fontWeight = item.bold ? 'bold' : 'normal';
    el.style.fontStyle = item.italic ? 'italic' : 'normal';
    el.textContent = item.text;

    el.addEventListener('click', (e) => {
      if (this.mode !== 'view') {
        e.stopPropagation();
        this.startInlineEditingAddedText(el, item, viewport);
      }
    });

    overlay.appendChild(el);
    return el;
  }

  startInlineEditingAddedText(el, item, viewport) {
    if (this.activeEditor) this.finishEditing();

    const input = document.createElement('textarea');
    input.className = 'inline-text-editor';
    input.value = item.text;
    input.rows = 1;
    input.style.fontSize = `${item.fontSize * viewport.scale}px`;
    input.style.fontFamily = item.fontFamily;
    input.style.color = item.color;

    el.innerHTML = '';
    el.appendChild(input);

    input.focus();
    input.select();

    this.activeEditor = {
      boxEl: el,
      inputEl: input,
      item,
      pageNum: item.pageNum,
      viewportScale: viewport.scale,
      isAddedText: true
    };

    this.updateFloatingToolbarValues(item);
    this.showFloatingToolbar(el.getBoundingClientRect());

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.finishEditingAddedText();
      }
    });
  }

  finishEditingAddedText() {
    if (!this.activeEditor || !this.activeEditor.isAddedText) return;
    const { boxEl, inputEl, item, viewportScale } = this.activeEditor;
    item.text = inputEl.value;

    boxEl.innerHTML = '';
    boxEl.textContent = item.text;
    boxEl.style.fontSize = `${item.fontSize * viewportScale}px`;
    boxEl.style.fontFamily = item.fontFamily;
    boxEl.style.color = item.color;

    this.activeEditor = null;
    this.hideFloatingToolbar();
    this.app.onEditsUpdated();
  }

  deleteEditItem(item) {
    const pageNum = item.pageNum;
    if (this.edits[pageNum]) {
      this.edits[pageNum] = this.edits[pageNum].filter(e => e.id !== item.id);
    }
    this.undoStack.push({ action: 'delete_item', item: { ...item } });
    this.app.onEditsUpdated();
  }

  undo() {
    if (!this.undoStack.length) return;
    const record = this.undoStack.pop();
    this.redoStack.push(record);

    if (record.action === 'edit_text') {
      this.revertItem(record.item);
    } else if (record.action === 'add_shape' || record.action === 'add_text_item' || record.action === 'add_sticky' || record.action === 'draw_ink') {
      this.deleteEditItem(record.item);
    } else if (record.action === 'delete_item') {
      const pageNum = record.item.pageNum;
      if (!this.edits[pageNum]) this.edits[pageNum] = [];
      this.edits[pageNum].push(record.item);
      this.app.refreshCurrentPage();
    }
  }

  redo() {
    if (!this.redoStack.length) return;
    const record = this.redoStack.pop();
    this.undoStack.push(record);

    const pageNum = record.item.pageNum;
    if (!this.edits[pageNum]) this.edits[pageNum] = [];
    this.edits[pageNum].push(record.item);
    this.app.refreshCurrentPage();
  }

  getTotalEditsCount() {
    return Object.values(this.edits).reduce((sum, list) => sum + list.length, 0);
  }

  getAllEdits() {
    return this.edits;
  }
}

window.PDFEditor = ExamNotesEditor;
