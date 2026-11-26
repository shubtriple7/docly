/**
 * Docly PDF Viewer Engine
 * Hi-DPI device-pixel rasterization, virtualization window (visible +- 1 page),
 * dynamic zoom re-rendering, memory capping (<16384px, <64MP), and DPI change tracking.
 */

import { repairCorruptedPdf } from '../pdf-editor/pdf-recovery.js';
import { decryptPdf } from '../pdf-editor/pdf-decryptor.js';

export class PdfViewer {
  constructor(store, eventBus, thumbnailDrawer, textEngine) {
    this.store = store;
    this.eventBus = eventBus;
    this.thumbnailDrawer = thumbnailDrawer;
    this.textEngine = textEngine;

    this.pdfDoc = null;
    this.baseScale = 1.25; // Base PDF 72 DPI -> CSS A4 desktop scale
    this.renderedPages = new Set();
    this.renderingPages = new Set();
    this.renderTasks = new Map();
    this.documentTasks = new Map();
    this.activePdfId = null;
    this.renderEpoch = 0;
    this.pageWrappers = new Map();
    this.pageViewports = new Map();
    this.visiblePages = new Set([1]);
    this.observer = null;
    this.container = null;
    this.zoomDebounceTimer = null;
    this.dpiQuery = null;
    this.dpiHandler = null;
    this.formEngine = null;
    this.ocrEngine = null;

    this.setupEventListeners();
  }

  setFormEngine(engine) {
    this.formEngine = engine;
  }

  setOcrEngine(engine) {
    this.ocrEngine = engine;
  }

  get scale() {
    return this.getEffectiveScale();
  }

  set scale(val) {
    // scale is dynamically calculated from baseScale * (zoomLevel / 100)
    this.baseScale = val / ((this.store.getState().zoomLevel || 100) / 100);
  }

  getEffectiveScale() {
    const zoomFactor = (this.store.getState().zoomLevel || 100) / 100;
    return this.baseScale * zoomFactor;
  }

  getDevicePixelRatio() {
    if (typeof window !== 'undefined' && window.__emulatedDPR) {
      return window.__emulatedDPR;
    }
    const quality = (this.store && this.store.getState().renderQuality) || 'high';
    if (quality === 'standard') return 1.0;
    const sysDpr = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
    if (quality === 'maximum') return Math.max(2.0, sysDpr);
    return sysDpr;
  }

  setupEventListeners() {
    this.eventBus.on('zoom:changed', ({ zoomLevel }) => {
      this.onZoomChanged(zoomLevel);
    });

    this.eventBus.on('render-quality:changed', () => {
      this.onDpiChanged();
    });

    this.setupDpiListener();
  }

  setupDpiListener() {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    if (this.dpiQuery && this.dpiHandler) {
      this.dpiQuery.removeEventListener('change', this.dpiHandler);
    }

    const currentDpr = window.devicePixelRatio || 1;
    this.dpiQuery = window.matchMedia(`(resolution: ${currentDpr}dppx)`);
    this.dpiHandler = () => {
      console.log('Display DPI change detected: new devicePixelRatio =', window.devicePixelRatio);
      this.setupDpiListener(); // Re-register with the new resolution query
      this.onDpiChanged();
    };
    this.dpiQuery.addEventListener('change', this.dpiHandler);
  }

  async onDpiChanged() {
    // Clear and re-render visible pages at the new display resolution
    this.renderedPages.clear();
    this.renderTasks.forEach((task) => {
      try {
        task.cancel();
      } catch {}
    });
    this.renderTasks.clear();
    this.renderingPages.clear();
    await this.renderVisiblePagesWindow(true);
    this.eventBus.emit('pdf:rendered');
  }

  cancelScheduledZoom() {
    clearTimeout(this.zoomDebounceTimer);
    this.zoomDebounceTimer = null;
    this.resolveScheduledZoom?.();
    this.resolveScheduledZoom = null;
  }

  async renderZoomImmediate(zoomLevel) {
    this.cancelScheduledZoom();
    if (zoomLevel && this.store) {
      this.store.setState({ zoomLevel });
    }
    this.renderId = (this.renderId || 0) + 1;
    const currentId = this.renderId;

    // 1. Update geometry of all page wrappers instantly to match current scale
    const cssScale = this.getEffectiveScale();
    this.pageWrappers.forEach((pageWrap, pNum) => {
      const origVp = this.pageViewports.get(pNum);
      if (origVp) {
        const newW = Math.round(origVp.width * (cssScale / origVp.scale));
        const newH = Math.round(origVp.height * (cssScale / origVp.scale));
        pageWrap.style.width = `${newW}px`;
        pageWrap.style.minHeight = `${newH}px`;
      }
    });

    // 2. Cancel any pending/in-flight render tasks
    this.renderTasks.forEach((task) => {
      try {
        task.cancel();
      } catch {}
    });
    this.renderTasks.clear();
    this.renderingPages.clear();

    // 3. Render visible pages at new resolution
    await this.renderVisiblePagesWindow(true);

    if (this.renderId === currentId) {
      this.eventBus.emit('pdf:rendered', {
        renderId: currentId,
        zoomLevel: zoomLevel || this.store.getState().zoomLevel || 100,
        dpr: this.getDevicePixelRatio()
      });
    }
  }

  onZoomChanged(zoomLevel) {
    // Instantly update page wrappers geometry
    const cssScale = this.getEffectiveScale();
    this.pageWrappers.forEach((pageWrap, pNum) => {
      const origVp = this.pageViewports.get(pNum);
      if (origVp) {
        const newW = Math.round(origVp.width * (cssScale / origVp.scale));
        const newH = Math.round(origVp.height * (cssScale / origVp.scale));
        pageWrap.style.width = `${newW}px`;
        pageWrap.style.minHeight = `${newH}px`;
      }
    });

    // Debounce sharp re-rendering by 100ms
    this.cancelScheduledZoom();
    return new Promise((resolve) => {
      this.resolveScheduledZoom = resolve;
      this.zoomDebounceTimer = setTimeout(async () => {
        this.zoomDebounceTimer = null;
        this.resolveScheduledZoom = null;
        try {
          await this.renderZoomImmediate(zoomLevel);
        } finally {
          resolve();
        }
      }, 100);
    });
  }

  init(containerElement) {
    this.container = containerElement;
    this.setupIntersectionObserver();
  }

  setupIntersectionObserver() {
    if (this.observer) {
      this.observer.disconnect();
    }

    const stage = document.getElementById('editor-stage');
    this.observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const pageNum = parseInt(entry.target.dataset.pageNum, 10);
          if (!pageNum) return;

          if (entry.isIntersecting) {
            this.visiblePages.add(pageNum);
            this.thumbnailDrawer.setActivePage(pageNum);
          } else {
            this.visiblePages.delete(pageNum);
          }
        });

        // Virtualize: Render visible +- 1 page window, release pages outside
        this.virtualizePages();
      },
      {
        root: stage || null,
        rootMargin: '200px 0px 200px 0px', // Preload buffer
        threshold: 0.01
      }
    );
  }

  /**
   * Keep only visible +- 1 pages rendered; release canvas for pages outside window.
   */
  virtualizePages() {
    if (this.visiblePages.size === 0) return;

    const visibleArr = Array.from(this.visiblePages);
    const minVis = Math.min(...visibleArr);
    const maxVis = Math.max(...visibleArr);

    const activeMin = Math.max(1, minVis - 1);
    const activeMax = Math.min(this.pdfDoc ? this.pdfDoc.numPages : 1, maxVis + 1);

    // 1. Render pages in active window
    for (let p = activeMin; p <= activeMax; p++) {
      if (!this.renderedPages.has(p) && !this.renderingPages.has(p)) {
        this.renderPageOnDemand(p);
      }
    }

    // 2. Release pages outside active window
    this.renderedPages.forEach((p) => {
      if (p < activeMin || p > activeMax) {
        this.releasePageCanvas(p);
      }
    });

    this.renderingPages.forEach((p) => {
      if (p < activeMin || p > activeMax) {
        this.releasePageCanvas(p);
      }
    });
  }

  releasePageCanvas(pageNum) {
    if (this.renderTasks.has(pageNum)) {
      try {
        this.renderTasks.get(pageNum).cancel();
      } catch {}
      this.renderTasks.delete(pageNum);
    }
    this.renderingPages.delete(pageNum);
    this.renderedPages.delete(pageNum);

    const pageWrap = this.pageWrappers.get(pageNum);
    if (!pageWrap) return;

    const canvas = pageWrap.querySelector('canvas');
    if (canvas) {
      // Releasing backing store immediately drops GPU/VRAM memory in Chromium
      canvas.width = 0;
      canvas.height = 0;
      canvas.remove();
    }

    const overlay = pageWrap.querySelector('.page-edit-overlay');
    if (overlay) {
      overlay.remove();
    }

    // Restore lightweight skeleton placeholder
    const vp = this.pageViewports.get(pageNum);
    const h = vp ? Math.round(vp.height) : 1052;
    pageWrap.innerHTML = `
      <div class="pdf-page-skeleton" style="width: 100%; height: ${h}px; display: flex; align-items: center; justify-content: center; color: #888; font-size: 12px;">
        Page ${pageNum}
      </div>
    `;
  }

  async renderVisiblePagesWindow(forceReRender = false) {
    if (!this.pdfDoc) return;
    const visibleArr = this.visiblePages.size > 0 ? Array.from(this.visiblePages) : [1];
    const minVis = Math.min(...visibleArr);
    const maxVis = Math.max(...visibleArr);

    const activeMin = Math.max(1, minVis - 1);
    const activeMax = Math.min(this.pdfDoc.numPages, maxVis + 1);

    for (let p = activeMin; p <= activeMax; p++) {
      if (forceReRender) {
        this.renderedPages.delete(p);
      }
      await this.renderPageOnDemand(p);
    }
  }

  resetDocumentView(documentId) {
    this.activePdfId = documentId;
    this.cancelScheduledZoom();
    this.renderId = (this.renderId || 0) + 1;
    const epoch = ++this.renderEpoch;
    this.renderTasks.forEach((task) => task.cancel());
    this.renderTasks.clear();
    this.observer?.disconnect();
    this.observer?.takeRecords();
    this.pdfDoc = null;
    this.renderedPages.clear();
    this.renderingPages.clear();
    this.pageWrappers.clear();
    this.pageViewports.clear();
    this.visiblePages.clear();

    if (this.container) {
      this.container.innerHTML = '';
    }
    document.getElementById('editor-stage')?.scrollTo(0, 0);
    this.thumbnailDrawer.clear();
    if (this.formEngine) {
      this.formEngine.clear();
    }

    return epoch;
  }

  async closeDocument(documentId) {
    const task = this.documentTasks.get(documentId);
    this.documentTasks.delete(documentId);
    if (this.activePdfId === documentId) this.resetDocumentView(null);
    if (task) await task.destroy().catch(() => {});
  }

  async showDocument(documentId) {
    const task = this.documentTasks.get(documentId);
    if (!task || this.activePdfId === documentId) return;
    const epoch = this.resetDocumentView(documentId);
    try {
      const pdf = await task.promise;
      if (epoch === this.renderEpoch) await this.renderDocument(pdf, epoch);
    } catch (error) {
      if (!task.destroyed) console.warn('Could not render the selected PDF:', error.message);
    }
  }

  async loadDocument(dataOrBytes, password = null) {
    if (!window.pdfjsLib) {
      throw new Error('PDF.js library is not loaded');
    }

    const sourceDocument = this.store.getState().documents.find((doc) => doc.id === this.store.getState().activeDocId);
    const documentId = sourceDocument?.id ?? null;
    const epoch = this.resetDocumentView(documentId);
    let bytesToLoad = dataOrBytes;
    if (password) {
      try {
        const decrypted = decryptPdf(dataOrBytes, password);
        bytesToLoad = decrypted;
        if (sourceDocument && decrypted !== dataOrBytes) sourceDocument.sourceEncrypted = true;
      } catch (decErr) {
        if (decErr.name === 'PasswordException' || decErr.message?.includes('password')) {
          this.showPasswordDialog(null, 2, dataOrBytes);
          return null;
        }
      }
    }

    const loadingTask = window.pdfjsLib.getDocument({
      data: bytesToLoad.slice(0),
      password: password || undefined
    });

    const previousTask = this.documentTasks.get(documentId);
    if (previousTask) previousTask.destroy().catch(() => {});
    if (documentId != null) this.documentTasks.set(documentId, loadingTask);
    loadingTask.onPassword = (updatePassword, reason) => {
      if (loadingTask.destroyed || epoch !== this.renderEpoch) return;
      if (sourceDocument) sourceDocument.sourceEncrypted = true;
      this.showPasswordDialog(updatePassword, reason, dataOrBytes);
    };

    let loadedPdf;
    try {
      loadedPdf = await loadingTask.promise;
    } catch (loadErr) {
      if (loadingTask.destroyed) return null;
      if (documentId != null && this.documentTasks.get(documentId) === loadingTask) this.documentTasks.delete(documentId);
      await loadingTask.destroy().catch(() => {});
      if (loadErr?.name === 'PasswordException' || loadErr?.message?.includes('password')) return null;
      if (epoch !== this.renderEpoch || sourceDocument?.sourceEncrypted) throw loadErr;
      loadedPdf = await this.attemptCorruptPdfRecovery(dataOrBytes, sourceDocument);
      if (!loadedPdf) throw loadErr;
      if (sourceDocument && !this.store.getState().documents.includes(sourceDocument)) {
        await loadedPdf.destroy();
        return null;
      }
      if (documentId != null) this.documentTasks.set(documentId, loadedPdf.loadingTask);
    }
    if (epoch === this.renderEpoch) await this.renderDocument(loadedPdf, epoch);
    return loadedPdf;
  }

  async renderDocument(loadedPdf, epoch) {
    this.pdfDoc = loadedPdf;
    this.visiblePages.add(1);
    const numPages = this.pdfDoc.numPages;
    this.thumbnailDrawer.setTotalPages(numPages);

    const cssScale = this.getEffectiveScale();
    const page1 = await loadedPdf.getPage(1);
    if (epoch !== this.renderEpoch) return loadedPdf;
    const vp1 = page1.getViewport({ scale: cssScale });
    const cssW = Math.round(vp1.width);
    const cssH = Math.round(vp1.height);

    for (let p = 1; p <= numPages; p++) {
      const pageWrap = document.createElement('div');
      pageWrap.className = 'a4-page-sheet pdf-page-sheet pdf-page-wrapper';
      pageWrap.id = `pdf-page-${p}`;
      pageWrap.dataset.pageNum = String(p);
      pageWrap.dataset.pageNumber = String(p);
      pageWrap.style.width = `${cssW}px`;
      pageWrap.style.minHeight = `${cssH}px`;
      pageWrap.style.padding = '0';
      pageWrap.style.position = 'relative';

      pageWrap.innerHTML = `
        <div class="pdf-page-skeleton" style="width: 100%; height: ${cssH}px; display: flex; align-items: center; justify-content: center; color: #888; font-size: 12px;">
          Page ${p}
        </div>
      `;

      this.container.appendChild(pageWrap);
      this.pageWrappers.set(p, pageWrap);
      this.pageViewports.set(p, vp1);

      if (this.observer) {
        this.observer.observe(pageWrap);
      }
    }

    // Fast-render Page 1 immediately
    await this.renderPageOnDemand(1, page1);
    if (epoch !== this.renderEpoch) return;
    this.thumbnailDrawer.renderThumbnail(page1, 1);
    this.queueBackgroundThumbnails();

    return loadedPdf;
  }

  showPasswordDialog(updatePasswordCallback, reason, dataOrBytes) {
    const existing = document.getElementById('pdf-password-modal');
    if (existing) existing.remove();

    const isIncorrect = reason === 2;
    const modal = document.createElement('div');
    modal.className = 'docly-modal-backdrop';
    modal.id = 'pdf-password-modal';
    modal.innerHTML = `
      <div class="docly-modal" style="width: 420px; padding: 24px; box-sizing: border-box;">
        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px;">
          <div style="width: 36px; height: 36px; border-radius: 8px; background: rgba(0, 120, 215, 0.1); display: flex; align-items: center; justify-content: center; color: #0078d4;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
          </div>
          <div>
            <h3 style="margin: 0; font-size: 16px; font-weight: 600; color: #1e293b;">Password Required</h3>
            <span style="font-size: 12px; color: #64748b;">This PDF document is encrypted.</span>
          </div>
        </div>

        ${isIncorrect ? '<div style="background: #fef2f2; border: 1px solid #fecaca; color: #dc2626; padding: 6px 12px; border-radius: 4px; font-size: 12px; margin-bottom: 12px;">Incorrect password. Please try again.</div>' : ''}

        <div style="margin-bottom: 18px;">
          <label style="display: block; font-size: 12px; font-weight: 500; color: #475569; margin-bottom: 6px;">Enter Password:</label>
          <div style="display: flex; gap: 6px;">
            <input type="password" id="pdf-pwd-input" style="flex: 1; padding: 8px 12px; font-size: 14px; border: 1px solid #cbd5e1; border-radius: 4px; box-sizing: border-box;" autofocus placeholder="Document password">
            <button id="pdf-pwd-toggle-btn" style="border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; padding: 0 10px; cursor: pointer; color: #64748b;" title="Show/Hide Password">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            </button>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; gap: 8px;">
          <button id="pdf-pwd-cancel" style="padding: 6px 14px; border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; font-size: 13px; cursor: pointer;">Cancel</button>
          <button id="pdf-pwd-submit" style="padding: 6px 18px; background: #0078d4; color: #fff; border: none; border-radius: 4px; font-size: 13px; cursor: pointer; font-weight: 500;">Unlock</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const input = modal.querySelector('#pdf-pwd-input');
    const toggle = modal.querySelector('#pdf-pwd-toggle-btn');

    toggle.addEventListener('click', () => {
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    const submit = () => {
      const val = input.value;
      modal.remove();
      if (typeof updatePasswordCallback === 'function') {
        updatePasswordCallback(val);
      } else {
        this.loadDocument(dataOrBytes, val);
      }
    };

    modal.querySelector('#pdf-pwd-submit').addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') modal.remove();
    });

    modal.querySelector('#pdf-pwd-cancel').addEventListener('click', () => {
      modal.remove();
    });

    input.focus();
  }

  async attemptCorruptPdfRecovery(dataOrBytes, sourceDocument) {
    try {
      const recoveryResult = repairCorruptedPdf(dataOrBytes);
      if (recoveryResult && recoveryResult.repairedBytes) {
        console.log(`[PdfViewer] Repaired corrupt PDF: salvaged ${recoveryResult.salvagedPages} pages, ${recoveryResult.recoveredObjects} objects.`);
        if (sourceDocument) sourceDocument.pdfBytes = recoveryResult.repairedBytes.slice(0);
        const recoveredPdfDoc = await window.pdfjsLib.getDocument({
          data: recoveryResult.repairedBytes
        }).promise;

        const toastEl = document.querySelector('.toast-container');
        if (toastEl) {
          const t = document.createElement('div');
          t.className = 'docly-toast success';
          t.textContent = `Damaged PDF automatically repaired: salvaged ${recoveryResult.salvagedPages} page(s).`;
          toastEl.appendChild(t);
          setTimeout(() => t.remove(), 4000);
        }
        return recoveredPdfDoc;
      }
    } catch (salvageErr) {
      console.warn('[PdfViewer] Primary recovery parser failed, trying pdf-lib fallback:', salvageErr);
    }

    try {
      const PDFLib = window.PDFLib || (await import('../../vendor/pdf-lib.min.js'));
      const { PDFDocument } = PDFLib;
      const repairedDoc = await PDFDocument.load(dataOrBytes, { ignoreEncryption: true });
      const repairedBytes = await repairedDoc.save();

      console.log('PDF successfully sanitized and repaired via pdf-lib!');
      const recoveredPdfDoc = await window.pdfjsLib.getDocument({
        data: repairedBytes
      }).promise;

      const toastEl = document.querySelector('.toast-container');
      if (toastEl) {
        const t = document.createElement('div');
        t.className = 'docly-toast success';
        t.textContent = 'Damaged PDF file was automatically repaired.';
        toastEl.appendChild(t);
        setTimeout(() => t.remove(), 3000);
      }
      return recoveredPdfDoc;
    } catch (recErr) {
      console.error('PDF recovery could not repair document:', recErr);
      return null;
    }
  }

  async renderPageOnDemand(pageNum, existingPage = null) {
    if (!this.pdfDoc || this.renderedPages.has(pageNum) || this.renderingPages.has(pageNum)) {
      return;
    }
    const epoch = this.renderEpoch;
    this.renderingPages.add(pageNum);

    try {
      const page = existingPage || (await this.pdfDoc.getPage(pageNum));
      if (epoch !== this.renderEpoch) return;
      const cssScale = this.getEffectiveScale();
      const viewport = page.getViewport({ scale: cssScale });
      this.pageViewports.set(pageNum, viewport);

      const pageWrap = this.pageWrappers.get(pageNum);
      if (!pageWrap) return;

      const cssWidth = Math.round(viewport.width);
      const cssHeight = Math.round(viewport.height);

      pageWrap.style.width = `${cssWidth}px`;
      pageWrap.style.minHeight = `${cssHeight}px`;

      // 1. Calculate Device Pixel Scaling (Hi-DPI)
      let dpr = this.getDevicePixelRatio();

      // Memory Guard: max 16384px dimension, max 64MP area
      let targetBufferW = Math.round(cssWidth * dpr);
      let targetBufferH = Math.round(cssHeight * dpr);
      const maxDim = 16384;
      const maxArea = 64 * 1024 * 1024;

      if (
        targetBufferW > maxDim ||
        targetBufferH > maxDim ||
        targetBufferW * targetBufferH > maxArea
      ) {
        const scaleClamp = Math.min(
          maxDim / Math.max(targetBufferW, targetBufferH),
          Math.sqrt(maxArea / (targetBufferW * targetBufferH))
        );
        dpr = dpr * scaleClamp;
        targetBufferW = Math.round(cssWidth * dpr);
        targetBufferH = Math.round(cssHeight * dpr);
        console.warn(
          `[PdfViewer] Canvas buffer exceeded safety limit; scaled DPR to ${dpr.toFixed(2)} for page ${pageNum}`
        );
      }

      // Create new canvas (render offscreen first to prevent visual flashing during re-render)
      const newCanvas = document.createElement('canvas');
      newCanvas.width = targetBufferW;
      newCanvas.height = targetBufferH;
      newCanvas.style.width = `${cssWidth}px`;
      newCanvas.style.height = `${cssHeight}px`;
      newCanvas.style.display = 'block';

      const ctx = newCanvas.getContext('2d', { willReadFrequently: true });
      const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null;

      if (this.renderTasks.has(pageNum)) {
        try {
          this.renderTasks.get(pageNum).cancel();
        } catch {}
        this.renderTasks.delete(pageNum);
      }

      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
        transform
      });
      this.renderTasks.set(pageNum, renderTask);

      try {
        await renderTask.promise;
      } catch (renderErr) {
        if (
          renderErr &&
          (renderErr.name === 'RenderingCancelledException' ||
            renderErr.message?.includes('cancel'))
        ) {
          // Render was cancelled by a newer scale or page change
          return;
        }
        throw renderErr;
      } finally {
        if (this.renderTasks.get(pageNum) === renderTask) this.renderTasks.delete(pageNum);
      }
      if (epoch !== this.renderEpoch) return;

      // Swap out old canvas without flicker
      const oldCanvas = pageWrap.querySelector('canvas');
      if (oldCanvas) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
        oldCanvas.remove();
      }

      // Clear any skeleton placeholder
      const skeleton = pageWrap.querySelector('.pdf-page-skeleton');
      if (skeleton) skeleton.remove();

      pageWrap.prepend(newCanvas);

      // Rebuild interactive text overlay matching new viewport
      let overlay = pageWrap.querySelector('.page-edit-overlay');
      if (overlay) {
        overlay.innerHTML = '';
      } else {
        overlay = document.createElement('div');
        overlay.className = 'page-edit-overlay';
        pageWrap.appendChild(overlay);
      }
      overlay.style.width = `${cssWidth}px`;
      overlay.style.height = `${cssHeight}px`;

      const textContent = await page.getTextContent();
      if (epoch !== this.renderEpoch) return;
      if (this.textEngine) {
        this.textEngine.buildTextOverlay(
          pageWrap,
          overlay,
          newCanvas,
          textContent,
          pageNum,
          viewport,
          page
        );
      }

      // 2. Scan and render interactive AcroForm fields
      if (this.formEngine) {
        const fields = await this.formEngine.scanPageAnnotations(page, pageNum, viewport);
        if (epoch !== this.renderEpoch) return;
        if (fields && fields.length > 0) {
          this.formEngine.renderFormFieldsOnPage(pageWrap, fields, pageNum);
        }
      }

      // Empty pages and vector drawings do not need OCR.
      if (this.ocrEngine && pageNum === 1 && !textContent?.items.some((item) => item.str?.trim())) {
        const { fnArray } = await page.getOperatorList();
        if (epoch !== this.renderEpoch) return;
        const ops = window.pdfjsLib.OPS;
        const imageOps = [ops.paintImageXObject, ops.paintImageXObjectRepeat, ops.paintInlineImageXObject,
          ops.paintInlineImageXObjectGroup, ops.paintImageMaskXObject, ops.paintImageMaskXObjectGroup,
          ops.paintImageMaskXObjectRepeat];
        if (this.store.getState().activeDocId === this.activePdfId && fnArray.some((op) => imageOps.includes(op))) {
          this.ocrEngine.showOcrPromptBanner(this.pdfDoc);
        }
      }

      this.renderedPages.add(pageNum);
      this.eventBus.emit('page:rendered', { pageNum, pageWrapper: pageWrap, scale: cssScale });
    } catch (err) {
      if (err && (err.name === 'RenderingCancelledException' || err.message?.includes('cancel'))) {
        return;
      }
      console.error(`Error rendering PDF page ${pageNum}:`, err);
    } finally {
      if (epoch === this.renderEpoch) this.renderingPages.delete(pageNum);
    }
  }

  queueBackgroundThumbnails() {
    let current = 2;
    const pdf = this.pdfDoc;
    const epoch = this.renderEpoch;
    const numPages = pdf?.numPages || 0;

    const renderNext = async () => {
      if (epoch !== this.renderEpoch || current > numPages) return;
      try {
        const page = await pdf.getPage(current);
        if (epoch !== this.renderEpoch) return;
        await this.thumbnailDrawer.renderThumbnail(page, current);
      } catch (err) {
        console.warn(`Idle thumbnail error for p${current}:`, err);
      }
      if (epoch !== this.renderEpoch) return;
      current++;
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(renderNext, { timeout: 1000 });
      } else {
        setTimeout(renderNext, 60);
      }
    };

    if (numPages > 1) {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(renderNext, { timeout: 1000 });
      } else {
        setTimeout(renderNext, 100);
      }
    }
  }

  scrollToPage(pageNum) {
    const el = this.pageWrappers.get(pageNum);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      this.visiblePages.clear();
      this.visiblePages.add(pageNum);
      this.virtualizePages();
      this.renderPageOnDemand(pageNum);

      // Flash highlight ring for citations / navigation
      el.style.transition = 'box-shadow 0.3s ease';
      el.style.boxShadow = '0 0 0 4px rgba(0, 120, 215, 0.7)';
      setTimeout(() => {
        el.style.boxShadow = '';
      }, 1500);
    }
  }

  destroy() {
    for (const documentId of this.documentTasks.keys()) this.closeDocument(documentId);
    this.cancelScheduledZoom();
    this.renderEpoch++;
    if (this.observer) {
      this.observer.disconnect();
    }
    if (this.dpiQuery && this.dpiHandler) {
      this.dpiQuery.removeEventListener('change', this.dpiHandler);
    }
    this.renderTasks.forEach((task) => {
      try {
        task.cancel();
      } catch {}
    });
    this.renderTasks.clear();
    this.renderedPages.clear();
    this.renderingPages.clear();
    this.pageWrappers.clear();
    this.pageViewports.clear();
    this.pdfDoc = null;
  }
}
