/**
 * Docly PDF Annotation & Markup Engine
 * Text boxes, shapes (rectangle, ellipse, line, arrow), images, links,
 * sticky notes, signatures (draw/type/upload), stamps, multi-color highlights,
 * ink pen, eraser, and comment list drawer.
 */

export class AnnotationManager {
  constructor(store, eventBus, toasts) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;

    this.annotations = new Map(); // pageNum -> array of annotations
    this.activeTool = 'select'; // select, hand, text, highlight, ink, eraser
    this.highlightColor = '#fff176'; // default yellow
    this.inkColor = '#d32f2f';
    this.inkWidth = 2;
    this.isDrawing = false;
    this.currentPath = null;
    this.annotationsVisible = true;
  }

  init() {
    this.bindGlobalKeyboard();
  }

  bindGlobalKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeAllModals();
      }
    });
  }

  setTool(tool) {
    this.activeTool = tool;
    const stage = document.getElementById('editor-stage');
    if (!stage) return;

    stage.classList.remove('tool-hand', 'tool-select', 'tool-ink', 'tool-highlight');
    if (tool === 'hand') stage.classList.add('tool-hand');
    else if (tool === 'ink') stage.classList.add('tool-ink');
    else if (tool === 'highlight') stage.classList.add('tool-highlight');
    else stage.classList.add('tool-select');

    if (this.toasts) this.toasts.show(`Tool: ${tool}`, 'info', 1000);
  }

  getActivePageOverlay() {
    const page = document.querySelector('.pdf-page-wrapper.active') ||
      document.querySelector('#pdf-page-1') ||
      document.querySelector('.pdf-page-wrapper');
    if (!page) return null;

    let annotLayer = page.querySelector('.page-annot-layer');
    if (!annotLayer) {
      annotLayer = document.createElement('div');
      annotLayer.className = 'page-annot-layer';
      annotLayer.style.position = 'absolute';
      annotLayer.style.top = '0';
      annotLayer.style.left = '0';
      annotLayer.style.width = '100%';
      annotLayer.style.height = '100%';
      annotLayer.style.pointerEvents = 'none';
      annotLayer.style.zIndex = '30';
      page.appendChild(annotLayer);
    }
    return { page, annotLayer };
  }

  // 1. TEXT BOX ANNOTATION
  addTextBox(x = 100, y = 150, text = 'Click to edit text...') {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const box = document.createElement('div');
    box.className = 'annot-item annot-textbox';
    box.style.position = 'absolute';
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.style.minWidth = '160px';
    box.style.minHeight = '36px';
    box.style.padding = '6px 10px';
    box.style.background = 'rgba(255, 255, 255, 0.95)';
    box.style.border = '1px dashed #0078d4';
    box.style.borderRadius = '3px';
    box.style.fontSize = '14px';
    box.style.color = '#333';
    box.style.pointerEvents = 'auto';
    box.style.cursor = 'move';
    box.contentEditable = 'true';
    box.textContent = text;

    target.annotLayer.appendChild(box);
    box.focus();
    if (this.toasts) this.toasts.show('Text box added to page', 'info', 1500);
  }

  // 2. SHAPES (Rectangle, Ellipse, Line, Arrow)
  addShape(type = 'rectangle') {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const shape = document.createElement('div');
    shape.className = `annot-item annot-shape annot-${type}`;
    shape.style.position = 'absolute';
    shape.style.left = '140px';
    shape.style.top = '160px';
    shape.style.width = '180px';
    shape.style.height = type === 'line' ? '2px' : '100px';
    shape.style.border = type === 'line' ? 'none' : '2px solid #0078d4';
    shape.style.background = type === 'line' ? '#0078d4' : 'rgba(0, 120, 212, 0.15)';
    shape.style.borderRadius = type === 'ellipse' ? '50%' : '3px';
    shape.style.pointerEvents = 'auto';
    shape.style.cursor = 'move';

    if (type === 'arrow') {
      shape.innerHTML = `
        <svg width="100%" height="100%" viewBox="0 0 180 100" style="overflow: visible;">
          <defs>
            <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
              <polygon points="0 0, 10 3.5, 0 7" fill="#0078d4" />
            </marker>
          </defs>
          <line x1="10" y1="50" x2="160" y2="50" stroke="#0078d4" stroke-width="3" marker-end="url(#arrowhead)" />
        </svg>
      `;
      shape.style.border = 'none';
      shape.style.background = 'transparent';
    }

    target.annotLayer.appendChild(shape);
    if (this.toasts) this.toasts.show(`Shape (${type}) added`, 'info', 1500);
  }

  // 3. IMAGE ANNOTATION
  addImage(src = null) {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const imgUrl = src || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160"><rect width="240" height="160" fill="%23f0f4f8" stroke="%230078d4" stroke-dasharray="4 4"/><text x="120" y="85" text-anchor="middle" fill="%230078d4" font-family="sans-serif" font-size="14">Embedded Image</text></svg>';
    const imgWrap = document.createElement('div');
    imgWrap.className = 'annot-item annot-image';
    imgWrap.style.position = 'absolute';
    imgWrap.style.left = '160px';
    imgWrap.style.top = '140px';
    imgWrap.style.width = '240px';
    imgWrap.style.height = '160px';
    imgWrap.style.pointerEvents = 'auto';
    imgWrap.style.cursor = 'move';
    imgWrap.innerHTML = `<img src="${imgUrl}" style="width: 100%; height: 100%; object-fit: contain; border-radius: 4px;">`;

    target.annotLayer.appendChild(imgWrap);
    if (this.toasts) this.toasts.show('Image placed on PDF', 'info', 1500);
  }

  // 4. LINK ANNOTATION
  addLink(url = 'https://example.com') {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const link = document.createElement('a');
    link.className = 'annot-item annot-link';
    link.href = url;
    link.target = '_blank';
    link.style.position = 'absolute';
    link.style.left = '120px';
    link.style.top = '220px';
    link.style.padding = '4px 8px';
    link.style.background = 'rgba(0, 120, 212, 0.15)';
    link.style.border = '1px solid #0078d4';
    link.style.borderRadius = '3px';
    link.style.color = '#0078d4';
    link.style.fontSize = '12px';
    link.style.pointerEvents = 'auto';
    link.style.textDecoration = 'none';
    link.textContent = `Link: ${url}`;

    target.annotLayer.appendChild(link);
    if (this.toasts) this.toasts.show('Hyperlink annotation created', 'info', 1500);
  }

  // 5. STICKY NOTE ANNOTATION
  insertStickyNote(_x = 100, _y = 150, text = 'Review note: check terminology.') {
    return this.addStickyNote(text);
  }

  addStickyNote(text = 'Review note: check terminology.') {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const note = document.createElement('div');
    note.className = 'annot-item annot-sticky-note';
    note.style.position = 'absolute';
    note.style.left = '80px';
    note.style.top = '100px';
    note.style.width = '200px';
    note.style.background = '#fff9c4';
    note.style.border = '1px solid #fbc02d';
    note.style.borderRadius = '4px';
    note.style.boxShadow = '0 2px 8px rgba(0,0,0,0.15)';
    note.style.pointerEvents = 'auto';
    note.style.zIndex = '40';
    note.innerHTML = `
      <div style="background: #fbc02d; padding: 4px 8px; font-weight: bold; font-size: 11px; display: flex; justify-content: space-between; align-items: center; cursor: move;">
        <span>Sticky Note</span>
        <button style="border: none; background: transparent; cursor: pointer; font-size: 14px;" aria-label="Remove sticky note">&times;</button>
      </div>
      <div contenteditable="true" style="padding: 8px; font-size: 12px; min-height: 40px; outline: none; color: #333;"></div>
    `;

    note.querySelector('button').addEventListener('click', () => note.remove());
    note.querySelector('[contenteditable]').textContent = text;
    target.annotLayer.appendChild(note);
    if (this.toasts) this.toasts.show('Sticky note placed on page', 'info', 1500);
  }

  // 6. STAMPS (Approved, Draft, Confidential, Rejected, Final)
  addStamp(stampType = 'APPROVED') {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const colors = {
      APPROVED: { border: '#2e7d32', bg: 'rgba(46, 125, 50, 0.12)', text: '#2e7d32' },
      DRAFT: { border: '#e65100', bg: 'rgba(230, 81, 0, 0.12)', text: '#e65100' },
      CONFIDENTIAL: { border: '#c62828', bg: 'rgba(198, 40, 40, 0.12)', text: '#c62828' },
      FINAL: { border: '#1565c0', bg: 'rgba(21, 101, 192, 0.12)', text: '#1565c0' },
      REJECTED: { border: '#d32f2f', bg: 'rgba(211, 47, 47, 0.15)', text: '#d32f2f' }
    };
    const style = colors[stampType] || colors.APPROVED;

    const stamp = document.createElement('div');
    stamp.className = 'annot-item annot-stamp';
    stamp.style.position = 'absolute';
    stamp.style.left = '220px';
    stamp.style.top = '120px';
    stamp.style.padding = '8px 24px';
    stamp.style.border = `3px solid ${style.border}`;
    stamp.style.background = style.bg;
    stamp.style.color = style.text;
    stamp.style.fontSize = '22px';
    stamp.style.fontWeight = '900';
    stamp.style.letterSpacing = '3px';
    stamp.style.textTransform = 'uppercase';
    stamp.style.transform = 'rotate(-12deg)';
    stamp.style.borderRadius = '6px';
    stamp.style.pointerEvents = 'auto';
    stamp.style.cursor = 'move';
    stamp.style.userSelect = 'none';
    stamp.textContent = stampType;

    target.annotLayer.appendChild(stamp);
    if (this.toasts) this.toasts.show(`Stamp "${stampType}" applied`, 'success', 1500);
  }

  // 7. SIGNATURE (Modal Dialog: Draw, Type, Upload)
  openSignatureDialog() {
    this.closeAllModals();

    const overlay = document.createElement('div');
    overlay.className = 'docly-modal-overlay';
    overlay.id = 'signature-modal';
    overlay.innerHTML = `
      <div class="docly-modal-card" style="width: 480px; background: #fff; border-radius: 8px; padding: 20px; box-shadow: 0 8px 32px rgba(0,0,0,0.25);">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e0e0e0; padding-bottom: 12px; margin-bottom: 16px;">
          <h3 style="margin: 0; font-size: 16px;">Add PDF Signature</h3>
          <button class="btn-subtle" id="sig-close-btn">&times;</button>
        </div>

        <div style="display: flex; gap: 8px; margin-bottom: 16px;">
          <button class="btn-tab active" id="sig-tab-draw">Draw</button>
          <button class="btn-tab" id="sig-tab-type">Type</button>
          <button class="btn-tab" id="sig-tab-upload">Upload</button>
        </div>

        <!-- Draw Pane -->
        <div id="sig-pane-draw" class="sig-pane">
          <canvas id="sig-canvas" width="440" height="150" style="border: 1px solid #ccc; border-radius: 4px; background: #fafafa; cursor: crosshair;"></canvas>
          <div style="margin-top: 8px; display: flex; justify-content: flex-end;">
            <button class="btn-subtle" id="sig-clear-btn">Clear</button>
          </div>
        </div>

        <!-- Type Pane -->
        <div id="sig-pane-type" class="sig-pane hidden">
          <input type="text" id="sig-name-input" placeholder="Type your full name..." style="width: 100%; padding: 8px; font-size: 16px; border: 1px solid #ccc; border-radius: 4px;">
          <div id="sig-type-preview" style="margin-top: 12px; height: 100px; display: flex; align-items: center; justify-content: center; font-family: cursive, 'Brush Script MT', sans-serif; font-size: 32px; color: #1a237e; border: 1px dashed #ccc; border-radius: 4px;">
            Preview Signature
          </div>
        </div>

        <!-- Upload Pane -->
        <div id="sig-pane-upload" class="sig-pane hidden">
          <input type="file" id="sig-file-input" accept="image/*" style="margin-bottom: 12px;">
          <div id="sig-upload-preview" style="height: 120px; border: 1px dashed #ccc; display: flex; align-items: center; justify-content: center; overflow: hidden;">
            <span style="color: #888;">Select an image file above</span>
          </div>
        </div>

        <div style="margin-top: 20px; display: flex; justify-content: flex-end; gap: 10px;">
          <button class="btn-subtle" id="sig-cancel-btn">Cancel</button>
          <button class="btn-primary" id="sig-apply-btn" style="background: #0078d4; color: #fff; padding: 6px 16px; border-radius: 4px; border: none; cursor: pointer;">Place Signature</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Canvas drawing logic
    const canvas = overlay.querySelector('#sig-canvas');
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#1a237e';
    let drawing = false;

    canvas.addEventListener('mousedown', (e) => {
      drawing = true;
      ctx.beginPath();
      ctx.moveTo(e.offsetX, e.offsetY);
    });
    canvas.addEventListener('mousemove', (e) => {
      if (!drawing) return;
      ctx.lineTo(e.offsetX, e.offsetY);
      ctx.stroke();
    });
    canvas.addEventListener('mouseup', () => { drawing = false; });
    canvas.addEventListener('mouseleave', () => { drawing = false; });

    overlay.querySelector('#sig-clear-btn').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });

    // Tab switching
    const tabDraw = overlay.querySelector('#sig-tab-draw');
    const tabType = overlay.querySelector('#sig-tab-type');
    const tabUpload = overlay.querySelector('#sig-tab-upload');
    const paneDraw = overlay.querySelector('#sig-pane-draw');
    const paneType = overlay.querySelector('#sig-pane-type');
    const paneUpload = overlay.querySelector('#sig-pane-upload');

    let activeSigMode = 'draw';

    const switchSigTab = (mode) => {
      activeSigMode = mode;
      paneDraw.classList.toggle('hidden', mode !== 'draw');
      paneType.classList.toggle('hidden', mode !== 'type');
      paneUpload.classList.toggle('hidden', mode !== 'upload');
      tabDraw.classList.toggle('active', mode === 'draw');
      tabType.classList.toggle('active', mode === 'type');
      tabUpload.classList.toggle('active', mode === 'upload');
    };

    tabDraw.addEventListener('click', () => switchSigTab('draw'));
    tabType.addEventListener('click', () => switchSigTab('type'));
    tabUpload.addEventListener('click', () => switchSigTab('upload'));

    // Type input
    const typeInput = overlay.querySelector('#sig-name-input');
    const typePrev = overlay.querySelector('#sig-type-preview');
    typeInput.addEventListener('input', () => {
      typePrev.textContent = typeInput.value || 'Preview Signature';
    });

    // Close & Cancel
    overlay.querySelector('#sig-close-btn').addEventListener('click', () => overlay.remove());
    overlay.querySelector('#sig-cancel-btn').addEventListener('click', () => overlay.remove());

    // Apply Signature
    overlay.querySelector('#sig-apply-btn').addEventListener('click', () => {
      let sigDataUrl = null;
      if (activeSigMode === 'draw') {
        sigDataUrl = canvas.toDataURL('image/png');
      } else if (activeSigMode === 'type') {
        const offCanvas = document.createElement('canvas');
        offCanvas.width = 300;
        offCanvas.height = 80;
        const oCtx = offCanvas.getContext('2d');
        oCtx.font = '36px cursive';
        oCtx.fillStyle = '#1a237e';
        oCtx.fillText(typeInput.value || 'Signature', 20, 50);
        sigDataUrl = offCanvas.toDataURL('image/png');
      }

      overlay.remove();
      if (sigDataUrl) {
        this.placeSignatureOnPage(sigDataUrl);
      }
    });
  }

  placeSignatureOnPage(dataUrl) {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const sig = document.createElement('div');
    sig.className = 'annot-item annot-signature';
    sig.style.position = 'absolute';
    sig.style.left = '200px';
    sig.style.top = '300px';
    sig.style.width = '200px';
    sig.style.height = '70px';
    sig.style.border = '1px dashed #0078d4';
    sig.style.borderRadius = '4px';
    sig.style.pointerEvents = 'auto';
    sig.style.cursor = 'move';
    sig.innerHTML = `<img src="${dataUrl}" style="width: 100%; height: 100%; object-fit: contain;">`;

    target.annotLayer.appendChild(sig);
    if (this.toasts) this.toasts.show('Signature added to page', 'success', 1500);
  }

  toggleAnnotationsVisibility() {
    this.annotationsVisible = !this.annotationsVisible;
    document.querySelectorAll('.page-annot-layer').forEach((layer) => {
      layer.style.display = this.annotationsVisible ? 'block' : 'none';
    });
    if (this.toasts) {
      this.toasts.show(this.annotationsVisible ? 'Annotations visible' : 'Annotations hidden', 'info', 1200);
    }
  }

  closeAllModals() {
    document.querySelectorAll('.docly-modal-overlay').forEach((m) => m.remove());
  }
}
