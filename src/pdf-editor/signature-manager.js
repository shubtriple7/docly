/**
 * Docly Signature Manager
 * Draw, type (cursive script), or upload signature images.
 * Persists signatures locally in localStorage for 1-click reuse.
 * Adds interactive resize handles and rotation stem on placed signatures.
 * Bakes placed signatures directly into output PDF via pdf-lib.
 */

export class SignatureManager {
  constructor(store, eventBus, toasts) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.storageKey = 'docly_saved_signatures';
    this.pdfViewer = null;
    this.eventBus.on('page:rendered', ({ pageNum, pageWrapper }) => {
      const doc = this.getActiveDocument();
      for (const signature of doc?.signatures?.[pageNum] || []) {
        this.renderSignature(pageWrapper, doc, signature);
      }
    });
  }

  setPdfViewer(pdfViewer) {
    this.pdfViewer = pdfViewer;
  }

  getPageScale(_pageWrap = null) {
    if (this.pdfViewer && typeof this.pdfViewer.getEffectiveScale === 'function') {
      return this.pdfViewer.getEffectiveScale();
    }
    const zoomFactor = (this.store.getState().zoomLevel || 100) / 100;
    return 1.25 * zoomFactor;
  }

  getSavedSignatures() {
    try {
      const data = localStorage.getItem(this.storageKey);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  }

  saveSignature(dataUrl, label = 'My Signature') {
    try {
      const list = this.getSavedSignatures();
      list.unshift({
        id: `sig_${Date.now()}`,
        label,
        dataUrl,
        createdAt: new Date().toISOString()
      });
      // Keep last 10 signatures
      if (list.length > 10) list.pop();
      localStorage.setItem(this.storageKey, JSON.stringify(list));
    } catch (err) {
      console.warn('Could not save signature to localStorage:', err);
    }
  }

  deleteSavedSignature(id) {
    try {
      let list = this.getSavedSignatures();
      list = list.filter((s) => s.id !== id);
      localStorage.setItem(this.storageKey, JSON.stringify(list));
    } catch {}
  }

  openSignatureDialog() {
    this.closeAllModals();

    const saved = this.getSavedSignatures();
    const overlay = document.createElement('div');
    overlay.className = 'docly-modal-backdrop';
    overlay.id = 'signature-manager-modal';

    let savedListHtml = '';
    if (saved.length > 0) {
      savedListHtml = `
        <div style="margin-top: 14px; border-top: 1px solid #e2e8f0; padding-top: 12px;">
          <span style="font-size: 11px; font-weight: 600; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px;">Saved Signatures</span>
          <div style="display: flex; gap: 8px; margin-top: 8px; overflow-x: auto; padding-bottom: 6px;" id="saved-sig-strip">
            ${saved
              .map(
                (s) => `
              <div class="saved-sig-card" data-sig-id="${s.id}" style="border: 1px solid #cbd5e1; border-radius: 4px; padding: 4px 8px; cursor: pointer; background: #f8fafc; display: flex; align-items: center; gap: 6px;">
                <img src="${s.dataUrl}" style="height: 32px; max-width: 90px; object-fit: contain;">
                <button class="btn-del-sig" data-del-id="${s.id}" style="border: none; background: transparent; color: #94a3b8; font-size: 14px; cursor: pointer;" title="Delete">&times;</button>
              </div>
            `
              )
              .join('')}
          </div>
        </div>
      `;
    }

    overlay.innerHTML = `
      <div class="docly-modal" style="width: 520px; padding: 22px; box-sizing: border-box;">
        <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; margin-bottom: 14px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0078d4" stroke-width="2">
              <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
            </svg>
            <h3 style="margin: 0; font-size: 16px; font-weight: 600; color: #0f172a;">Add Signature</h3>
          </div>
          <button class="btn-subtle" id="sig-close-btn" style="border: none; background: transparent; font-size: 18px; cursor: pointer; color: #64748b;">&times;</button>
        </div>

        <div style="display: flex; gap: 8px; margin-bottom: 14px;">
          <button class="ribbon-btn small active" id="sig-tab-draw">Draw</button>
          <button class="ribbon-btn small" id="sig-tab-type">Type</button>
          <button class="ribbon-btn small" id="sig-tab-upload">Upload Image</button>
        </div>

        <!-- 1. DRAW PANE -->
        <div id="sig-pane-draw" class="sig-pane">
          <canvas id="sig-canvas" width="476" height="150" style="border: 1px solid #cbd5e1; border-radius: 6px; background: #ffffff; cursor: crosshair; display: block;"></canvas>
          <div style="margin-top: 8px; display: flex; justify-content: space-between; align-items: center;">
            <div style="display: flex; gap: 6px; align-items: center;">
              <span style="font-size: 11px; color: #64748b;">Color:</span>
              <button class="sig-color-dot active" data-color="#0f172a" style="width: 16px; height: 16px; border-radius: 50%; background: #0f172a; border: 2px solid #fff; outline: 1px solid #94a3b8; cursor: pointer;"></button>
              <button class="sig-color-dot" data-color="#1d4ed8" style="width: 16px; height: 16px; border-radius: 50%; background: #1d4ed8; border: 2px solid #fff; cursor: pointer;"></button>
            </div>
            <button class="btn-subtle" id="sig-clear-btn" style="padding: 4px 10px; font-size: 12px; border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; cursor: pointer;">Clear</button>
          </div>
        </div>

        <!-- 2. TYPE PANE -->
        <div id="sig-pane-type" class="sig-pane" style="display: none;">
          <input type="text" id="sig-name-input" placeholder="Type your name or initials..." style="width: 100%; padding: 8px 12px; font-size: 14px; border: 1px solid #cbd5e1; border-radius: 4px; box-sizing: border-box;">
          <div id="sig-type-preview" style="margin-top: 12px; height: 110px; display: flex; align-items: center; justify-content: center; font-family: 'Brush Script MT', cursive, Georgia, serif; font-size: 36px; color: #0f172a; border: 1px dashed #cbd5e1; border-radius: 6px; background: #fafafa; font-style: italic;">
            Signature Preview
          </div>
        </div>

        <!-- 3. UPLOAD PANE -->
        <div id="sig-pane-upload" class="sig-pane" style="display: none;">
          <input type="file" id="sig-file-input" accept="image/png,image/jpeg,image/svg+xml" style="width: 100%; font-size: 13px;">
          <div id="sig-upload-preview" style="margin-top: 12px; height: 110px; border: 1px dashed #cbd5e1; border-radius: 6px; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #fafafa;">
            <span style="color: #94a3b8; font-size: 12px;">Select PNG, JPEG, or SVG signature</span>
          </div>
        </div>

        ${savedListHtml}

        <div style="margin-top: 18px; display: flex; justify-content: flex-end; gap: 8px;">
          <button class="btn-subtle" id="sig-cancel-btn" style="padding: 6px 14px; border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; cursor: pointer; font-size: 13px;">Cancel</button>
          <button id="sig-apply-btn" style="padding: 6px 18px; background: #0078d4; color: #fff; border: none; border-radius: 4px; cursor: pointer; font-size: 13px; font-weight: 500;">Place on PDF</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    // Canvas drawing setup
    const canvas = overlay.querySelector('#sig-canvas');
    const ctx = canvas.getContext('2d');
    let strokeColor = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = strokeColor;
    let isDrawing = false;
    let hasStrokes = false;

    canvas.addEventListener('mousedown', (e) => {
      isDrawing = true;
      hasStrokes = true;
      ctx.beginPath();
      ctx.moveTo(e.offsetX, e.offsetY);
    });
    canvas.addEventListener('mousemove', (e) => {
      if (!isDrawing) return;
      ctx.lineTo(e.offsetX, e.offsetY);
      ctx.stroke();
    });
    canvas.addEventListener('mouseup', () => { isDrawing = false; });
    canvas.addEventListener('mouseleave', () => { isDrawing = false; });

    overlay.querySelector('#sig-clear-btn').addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      hasStrokes = false;
    });

    // Color pickers
    overlay.querySelectorAll('.sig-color-dot').forEach((dot) => {
      dot.addEventListener('click', () => {
        overlay.querySelectorAll('.sig-color-dot').forEach((d) => d.style.outline = 'none');
        dot.style.outline = '1px solid #94a3b8';
        strokeColor = dot.dataset.color;
        ctx.strokeStyle = strokeColor;
      });
    });

    // Tab Switching
    let activeMode = 'draw';
    const tabDraw = overlay.querySelector('#sig-tab-draw');
    const tabType = overlay.querySelector('#sig-tab-type');
    const tabUpload = overlay.querySelector('#sig-tab-upload');
    const paneDraw = overlay.querySelector('#sig-pane-draw');
    const paneType = overlay.querySelector('#sig-pane-type');
    const paneUpload = overlay.querySelector('#sig-pane-upload');

    const switchMode = (mode) => {
      activeMode = mode;
      paneDraw.style.display = mode === 'draw' ? 'block' : 'none';
      paneType.style.display = mode === 'type' ? 'block' : 'none';
      paneUpload.style.display = mode === 'upload' ? 'block' : 'none';
      tabDraw.classList.toggle('active', mode === 'draw');
      tabType.classList.toggle('active', mode === 'type');
      tabUpload.classList.toggle('active', mode === 'upload');
    };

    tabDraw.addEventListener('click', () => switchMode('draw'));
    tabType.addEventListener('click', () => switchMode('type'));
    tabUpload.addEventListener('click', () => switchMode('upload'));

    // Type input
    const typeInput = overlay.querySelector('#sig-name-input');
    const typePrev = overlay.querySelector('#sig-type-preview');
    typeInput.addEventListener('input', () => {
      typePrev.textContent = typeInput.value.trim() || 'Signature Preview';
    });

    // Upload input
    let uploadedDataUrl = null;
    const fileInput = overlay.querySelector('#sig-file-input');
    const uploadPrev = overlay.querySelector('#sig-upload-preview');
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (loadEvent) => {
        uploadedDataUrl = loadEvent.target.result;
        uploadPrev.innerHTML = `<img src="${uploadedDataUrl}" style="max-height: 90px; max-width: 90%; object-fit: contain;">`;
      };
      reader.readAsDataURL(file);
    });

    // Saved signature click
    overlay.querySelectorAll('.saved-sig-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.classList.contains('btn-del-sig')) {
          e.stopPropagation();
          const delId = e.target.dataset.delId;
          this.deleteSavedSignature(delId);
          card.remove();
          return;
        }
        const sigObj = saved.find((s) => s.id === card.dataset.sigId);
        if (sigObj) {
          overlay.remove();
          this.placeSignatureOnActivePage(sigObj.dataUrl);
        }
      });
    });

    // Close buttons
    overlay.querySelector('#sig-close-btn').addEventListener('click', () => overlay.remove());
    overlay.querySelector('#sig-cancel-btn').addEventListener('click', () => overlay.remove());

    // Place Signature Action
    overlay.querySelector('#sig-apply-btn').addEventListener('click', () => {
      let finalDataUrl = null;
      let label = 'Signature';

      if (activeMode === 'draw') {
        if (!hasStrokes) {
          if (this.toasts) this.toasts.show('Please draw your signature before placing.', 'warning');
          return;
        }
        finalDataUrl = canvas.toDataURL('image/png');
        label = 'Drawn Signature';
      } else if (activeMode === 'type') {
        const val = typeInput.value.trim();
        if (!val) {
          if (this.toasts) this.toasts.show('Please type your signature.', 'warning');
          return;
        }
        const off = document.createElement('canvas');
        off.width = 440;
        off.height = 120;
        const oCtx = off.getContext('2d');
        oCtx.font = "italic 44px 'Brush Script MT', cursive, Georgia, serif";
        oCtx.fillStyle = strokeColor;
        oCtx.textBaseline = 'middle';
        oCtx.fillText(val, 24, 60);
        finalDataUrl = off.toDataURL('image/png');
        label = `Typed: ${val}`;
      } else if (activeMode === 'upload') {
        if (!uploadedDataUrl) {
          if (this.toasts) this.toasts.show('Please select an image file.', 'warning');
          return;
        }
        finalDataUrl = uploadedDataUrl;
        label = 'Uploaded Signature';
      }

      if (finalDataUrl) {
        this.saveSignature(finalDataUrl, label);
        overlay.remove();
        this.placeSignatureOnActivePage(finalDataUrl);
      }
    });
  }

  placeSignatureOnPage(pageNum, dataUrl, x = 160, y = 280, width = 180, height = 65, rotationDeg = 0) {
    const pageWrap =
      document.getElementById(`pdf-page-${pageNum}`) ||
      document.querySelector(`.pdf-page-wrapper[data-page-num="${pageNum}"]`) ||
      document.querySelector('.pdf-page-wrapper.active') ||
      document.querySelector('#pdf-page-1');
    if (!pageWrap) {
      if (this.toasts) this.toasts.show(`PDF page ${pageNum} not found.`, 'warning');
      return;
    }
    return this._createSignatureElement(pageWrap, pageNum, dataUrl, x, y, width, height, rotationDeg);
  }

  placeSignatureOnActivePage(dataUrl, x = 160, y = 280, width = 180, height = 65, rotationDeg = 0) {
    const pageWrap =
      document.querySelector('.pdf-page-wrapper.active') ||
      document.querySelector('#pdf-page-1') ||
      document.querySelector('.pdf-page-sheet');
    if (!pageWrap) {
      if (this.toasts) this.toasts.show('No active PDF page to place signature.', 'warning');
      return;
    }
    const pageNum = parseInt(pageWrap.dataset.pageNum || '1', 10);
    return this._createSignatureElement(pageWrap, pageNum, dataUrl, x, y, width, height, rotationDeg);
  }

  getActiveDocument() {
    const state = this.store.getState();
    return state.documents.find((doc) => doc.id === state.activeDocId);
  }

  markModified(doc) {
    doc.isModified = true;
    this.eventBus.emit('doc:modified', doc);
  }

  _createSignatureElement(pageWrap, pageNum, dataUrl, x, y, width, height, rotationDeg) {
    const doc = this.getActiveDocument();
    if (!doc) return;
    const scale = this.getPageScale(pageWrap);
    const signature = {
      id: 'sig_' + globalThis.crypto.randomUUID(), pageNum, dataUrl, rotationDeg,
      x, y, width, height, pdfX: x / scale,
      pdfY: (pageWrap.clientHeight - y - height) / scale,
      pdfWidth: width / scale, pdfHeight: height / scale
    };
    doc.signatures ??= {};
    doc.signatures[pageNum] ??= [];
    doc.signatures[pageNum].push(signature);
    this.renderSignature(pageWrap, doc, signature);
    this.markModified(doc);
    this.store.pushAction({
      description: `Add signature to page ${pageNum}`,
      undo: () => {
        doc.signatures[pageNum] = doc.signatures[pageNum].filter((item) => item !== signature);
        if (this.getActiveDocument() === doc) document.getElementById(signature.id)?.remove();
        this.markModified(doc);
      },
      redo: () => {
        doc.signatures[pageNum].push(signature);
        if (this.getActiveDocument() === doc) {
          const page = document.getElementById('pdf-page-' + pageNum);
          if (page) this.renderSignature(page, doc, signature);
        }
        this.markModified(doc);
      }
    });
    this.toasts?.show('Signature placed! Drag to reposition or use the resize handles.', 'success');
  }

  renderSignature(pageWrap, doc, signature) {
    if (document.getElementById(signature.id)) return;
    const scale = this.getPageScale(pageWrap);
    const width = signature.pdfWidth * scale;
    const height = signature.pdfHeight * scale;
    const x = signature.pdfX * scale;
    const y = pageWrap.clientHeight - signature.pdfY * scale - height;
    const { rotationDeg } = signature;
    let annotLayer = pageWrap.querySelector('.page-annot-layer');
    if (!annotLayer) {
      annotLayer = document.createElement('div');
      annotLayer.className = 'page-annot-layer';
      annotLayer.style.position = 'absolute';
      annotLayer.style.inset = '0';
      annotLayer.style.zIndex = '30';
      annotLayer.style.pointerEvents = 'none';
      pageWrap.appendChild(annotLayer);
    }

    const wrap = document.createElement('div');
    wrap.className = 'annot-signature-placed';
    wrap.id = signature.id;
    wrap.style.position = 'absolute';
    wrap.style.left = `${x}px`;
    wrap.style.top = `${y}px`;
    wrap.style.width = `${width}px`;
    wrap.style.height = `${height}px`;
    wrap.style.pointerEvents = 'auto';
    wrap.style.cursor = 'move';
    wrap.style.userSelect = 'none';
    if (rotationDeg !== 0) {
      wrap.style.transform = `rotate(${rotationDeg}deg)`;
    }

    wrap.innerHTML = `
      <img alt="" class="sig-content-img" style="width: 100%; height: 100%; object-fit: contain; pointer-events: none; display: block;">
      <div class="sig-handle tl" data-handle="tl"></div>
      <div class="sig-handle tr" data-handle="tr"></div>
      <div class="sig-handle bl" data-handle="bl"></div>
      <div class="sig-handle br" data-handle="br"></div>
      <div class="sig-rot-handle" data-handle="rot"></div>
    `;

    wrap.querySelector('img').src = signature.dataUrl;
    annotLayer.appendChild(wrap);

    this.bindInteractiveHandles(wrap, pageWrap, doc, signature);
  }

  bindInteractiveHandles(wrap, pageWrap, doc, sigItem) {
    wrap.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const handle = e.target.dataset.handle;
      const startX = e.clientX;
      const startY = e.clientY;
      const startLeft = parseFloat(wrap.style.left) || 0;
      const startTop = parseFloat(wrap.style.top) || 0;
      const startW = parseFloat(wrap.style.width) || 100;
      const startH = parseFloat(wrap.style.height) || 50;
      const bounds = wrap.getBoundingClientRect();
      const centerX = bounds.left + bounds.width / 2;
      const centerY = bounds.top + bounds.height / 2;
      const angleAt = (x, y) => Math.atan2(y - centerY, x - centerX) * 180 / Math.PI;
      const startAngle = angleAt(startX, startY);
      const startRotation = sigItem.rotationDeg || 0;
      let rotation = startRotation;

      e.stopPropagation();
      e.preventDefault();

      const onMouseMove = (moveEv) => {
        const dx = moveEv.clientX - startX;
        const dy = moveEv.clientY - startY;

        if (handle === 'rot') {
          const angle = startRotation + angleAt(moveEv.clientX, moveEv.clientY) - startAngle;
          rotation = Math.round(((angle % 360 + 360) % 360) * 100) / 100 % 360;
          wrap.style.transform = `rotate(${rotation}deg)`;
        } else if (!handle) {
          wrap.style.left = `${Math.max(0, startLeft + dx)}px`;
          wrap.style.top = `${Math.max(0, startTop + dy)}px`;
        } else {
          if (handle === 'br') {
            wrap.style.width = `${Math.max(40, startW + dx)}px`;
            wrap.style.height = `${Math.max(20, startH + dy)}px`;
          } else if (handle === 'bl') {
            const newW = Math.max(40, startW - dx);
            wrap.style.width = `${newW}px`;
            wrap.style.left = `${startLeft + (startW - newW)}px`;
            wrap.style.height = `${Math.max(20, startH + dy)}px`;
          } else if (handle === 'tr') {
            const newH = Math.max(20, startH - dy);
            wrap.style.height = `${newH}px`;
            wrap.style.top = `${startTop + (startH - newH)}px`;
            wrap.style.width = `${Math.max(40, startW + dx)}px`;
          } else if (handle === 'tl') {
            const newW = Math.max(40, startW - dx);
            const newH = Math.max(20, startH - dy);
            wrap.style.width = `${newW}px`;
            wrap.style.height = `${newH}px`;
            wrap.style.left = `${startLeft + (startW - newW)}px`;
            wrap.style.top = `${startTop + (startH - newH)}px`;
          }
        }
      };

      const onMouseUp = () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        sigItem.rotationDeg = rotation;

        sigItem.x = parseFloat(wrap.style.left);
        sigItem.y = parseFloat(wrap.style.top);
        sigItem.width = parseFloat(wrap.style.width);
        sigItem.height = parseFloat(wrap.style.height);
        const scale = this.getPageScale(pageWrap);
        sigItem.pdfX = sigItem.x / scale;
        sigItem.pdfY = (pageWrap.clientHeight - (sigItem.y + sigItem.height)) / scale;
        sigItem.pdfWidth = sigItem.width / scale;
        sigItem.pdfHeight = sigItem.height / scale;
        this.markModified(doc);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });
  }

  closeAllModals() {
    const existing = document.getElementById('signature-manager-modal');
    if (existing) existing.remove();
  }
}
