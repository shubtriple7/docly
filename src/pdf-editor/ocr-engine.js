/**
 * Docly Offline OCR Engine
 * Uses locally bundled Tesseract.js to detect scanned PDFs,
 * generate invisible searchable/selectable text overlays over scans,
 * and integrate with TextEngine for in-place editing and pdf-lib export.
 */

export class OcrEngine {
  constructor(store, eventBus, toasts, textEngine) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.textEngine = textEngine;
    this.worker = null;
    this.isProcessing = false;
    this.cancelled = false;
    this.activeModal = null;
  }

  /**
   * Check if loaded PDF has pages with 0 text content (scanned document)
   */
  async checkDocumentForScans(pdfDoc, _pageWrapMap) {
    if (!pdfDoc) return false;
    try {
      let emptyPages = 0;
      const totalToCheck = Math.min(pdfDoc.numPages, 3);
      for (let p = 1; p <= totalToCheck; p++) {
        const page = await pdfDoc.getPage(p);
        const tc = await page.getTextContent();
        if (!tc || !tc.items || tc.items.length === 0) {
          emptyPages++;
        }
      }

      if (emptyPages > 0) {
        this.showOcrPromptBanner(pdfDoc);
        return true;
      }
    } catch (err) {
      console.warn('OCR check error:', err);
    }
    return false;
  }

  showOcrPromptBanner(pdfDoc) {
    this.dismissBanner();

    const banner = document.createElement('div');
    banner.id = 'ocr-prompt-banner';
    banner.className = 'ocr-prompt-banner';
    banner.innerHTML = `
      <div class="ocr-banner-content">
        <svg class="ocr-banner-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 7V4h16v3M4 17v3h16v-3M2 12h20"/>
          <circle cx="12" cy="12" r="3"/>
        </svg>
        <span class="ocr-banner-text">This document appears to be scanned or contains image-only pages. Make it searchable and editable with offline OCR?</span>
      </div>
      <div class="ocr-banner-actions">
        <button id="btn-run-ocr" class="ocr-btn-primary">Make Searchable</button>
        <button id="btn-dismiss-ocr" class="ocr-btn-secondary">Dismiss</button>
      </div>
    `;

    const viewerContainer = document.getElementById('paper-viewport') || document.body;
    viewerContainer.prepend(banner);

    banner.querySelector('#btn-run-ocr').addEventListener('click', () => {
      this.dismissBanner();
      this.runOcrOnDocument(pdfDoc);
    });

    banner.querySelector('#btn-dismiss-ocr').addEventListener('click', () => {
      this.dismissBanner();
    });
  }

  dismissBanner() {
    const existing = document.getElementById('ocr-prompt-banner');
    if (existing) existing.remove();
  }

  /**
   * Run OCR across document pages with progress modal and cancel support
   */
  async runOcrOnDocument(pdfDoc, startPage = 1, endPage = null) {
    if (this.isProcessing) return;
    this.isProcessing = true;
    this.cancelled = false;

    const numPages = pdfDoc ? pdfDoc.numPages : 1;
    const toPage = endPage ? Math.min(endPage, numPages) : numPages;

    this.showProgressModal(toPage - startPage + 1);

    try {
      // Lazy load Tesseract
      const Tesseract = window.Tesseract || (await import('../../node_modules/tesseract.js/dist/tesseract.esm.min.js')).default || window.Tesseract;
      
      const { createWorker } = Tesseract;
      this.worker = await createWorker('eng', 1, {
        workerPath: './assets/tesseract/worker.min.js',
        corePath: './assets/tesseract/tesseract-core.wasm.js',
        langPath: './assets/tesseract',
        gzip: true,
        logger: (m) => {
          if (this.cancelled) return;
          this.updateProgress(m);
        }
      });

      let totalWordsRecognized = 0;

      for (let p = startPage; p <= toPage; p++) {
        if (this.cancelled) break;

        this.updatePageProgress(p, toPage);

        // Get page canvas or render page to offscreen canvas
        const pageWrap = document.getElementById(`pdf-page-${p}`);
        let canvas = pageWrap ? pageWrap.querySelector('canvas') : null;
        let tempCanvas = null;

        if (!canvas) {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 1.5 });
          tempCanvas = document.createElement('canvas');
          tempCanvas.width = vp.width;
          tempCanvas.height = vp.height;
          const ctx = tempCanvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          canvas = tempCanvas;
        }

        const res = await this.worker.recognize(canvas);
        if (this.cancelled) break;

        const words = (res && res.data && res.data.words) || [];
        const lines = (res && res.data && res.data.lines) || [];
        totalWordsRecognized += words.length;

        // Apply invisible text overlay to the page
        await this.applyOcrOverlayToPage(p, lines, words, canvas);

        if (tempCanvas) {
          tempCanvas.width = 0;
          tempCanvas.height = 0;
        }
      }

      if (this.worker) {
        await this.worker.terminate();
        this.worker = null;
      }

      this.closeProgressModal();
      this.isProcessing = false;

      if (this.cancelled) {
        if (this.toasts) this.toasts.show('OCR operation cancelled.', 'warning');
      } else {
        if (this.toasts) {
          this.toasts.show(`OCR completed! ${totalWordsRecognized} words made searchable and editable.`, 'success');
        }
        this.eventBus.emit('ocr:completed', { totalWords: totalWordsRecognized });
      }
    } catch (err) {
      console.error('OCR processing error:', err);
      this.closeProgressModal();
      this.isProcessing = false;
      if (this.worker) {
        try { await this.worker.terminate(); } catch {}
        this.worker = null;
      }
      if (this.toasts) this.toasts.show(`OCR failed: ${err.message}`, 'error');
    }
  }

  showProgressModal(_totalCount) {
    this.closeProgressModal();

    const overlay = document.createElement('div');
    overlay.className = 'docly-modal-backdrop';
    overlay.id = 'ocr-progress-modal';
    overlay.innerHTML = `
      <div class="docly-modal" style="width: 440px; padding: 24px; box-sizing: border-box;">
        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 16px;">
          <div style="width: 36px; height: 36px; border-radius: 8px; background: rgba(0, 120, 215, 0.1); display: flex; align-items: center; justify-content: center; color: #0078d4;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M4 7V4h16v3M4 17v3h16v-3M2 12h20"/><circle cx="12" cy="12" r="3"/>
            </svg>
          </div>
          <div>
            <h3 style="margin: 0; font-size: 15px; font-weight: 600; color: #1e293b;">Offline Document OCR</h3>
            <span id="ocr-status-subtitle" style="font-size: 12px; color: #64748b;">Initializing neural text recognition...</span>
          </div>
        </div>

        <div style="margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; font-size: 12px; color: #475569; margin-bottom: 6px;">
            <span id="ocr-progress-label">Preparing pages...</span>
            <span id="ocr-progress-percent">0%</span>
          </div>
          <div style="width: 100%; height: 8px; background: #e2e8f0; border-radius: 4px; overflow: hidden;">
            <div id="ocr-progress-bar" style="width: 0%; height: 100%; background: #0078d4; transition: width 0.2s ease;"></div>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end;">
          <button id="ocr-cancel-btn" style="padding: 6px 16px; border: 1px solid #cbd5e1; background: #fff; border-radius: 4px; font-size: 13px; cursor: pointer; color: #334155;">
            Cancel
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    this.activeModal = overlay;

    overlay.querySelector('#ocr-cancel-btn').addEventListener('click', () => {
      this.cancelOcr();
    });
  }

  cancelOcr() {
    this.cancelled = true;
    const label = document.getElementById('ocr-progress-label');
    if (label) label.textContent = 'Cancelling...';
    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {}
      this.worker = null;
    }
    this.closeProgressModal();
    this.isProcessing = false;
    if (this.toasts) this.toasts.show('OCR Cancelled', 'info');
  }

  updatePageProgress(currentPage, totalPages) {
    const subtitle = document.getElementById('ocr-status-subtitle');
    const label = document.getElementById('ocr-progress-label');
    if (subtitle) subtitle.textContent = `Processing page ${currentPage} of ${totalPages}...`;
    if (label) label.textContent = `Scanning page ${currentPage}...`;
  }

  updateProgress(m) {
    if (!m || !m.status) return;
    const bar = document.getElementById('ocr-progress-bar');
    const pct = document.getElementById('ocr-progress-percent');
    const label = document.getElementById('ocr-progress-label');

    const progress = Math.min(100, Math.round((m.progress || 0) * 100));
    if (bar) bar.style.width = `${progress}%`;
    if (pct) pct.textContent = `${progress}%`;
    if (label) label.textContent = `${m.status} (${progress}%)`;
  }

  closeProgressModal() {
    if (this.activeModal) {
      this.activeModal.remove();
      this.activeModal = null;
    }
    const m = document.getElementById('ocr-progress-modal');
    if (m) m.remove();
  }

  /**
   * Inject invisible searchable text layer and interactive edit blocks onto page
   */
  async applyOcrOverlayToPage(pageNum, lines, words, canvas) {
    const pageWrap = document.getElementById(`pdf-page-${pageNum}`);
    if (!pageWrap) return;

    let ocrLayer = pageWrap.querySelector('.page-ocr-layer');
    if (!ocrLayer) {
      ocrLayer = document.createElement('div');
      ocrLayer.className = 'page-ocr-layer';
      ocrLayer.style.position = 'absolute';
      ocrLayer.style.inset = '0';
      ocrLayer.style.zIndex = '15';
      ocrLayer.style.pointerEvents = 'auto';
      pageWrap.appendChild(ocrLayer);
    }
    ocrLayer.innerHTML = '';

    const canvasW = canvas.width || 1;
    const canvasH = canvas.height || 1;
    const cssW = pageWrap.clientWidth || parseFloat(pageWrap.style.width) || canvasW;
    const cssH = pageWrap.clientHeight || parseFloat(pageWrap.style.minHeight) || canvasH;

    const scaleX = cssW / canvasW;
    const scaleY = cssH / canvasH;

    // Record OCR lines in document store for export
    const activeDoc = this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId);
    if (activeDoc) {
      if (!activeDoc.ocrData) activeDoc.ocrData = {};
      activeDoc.ocrData[pageNum] = [];
    }

    lines.forEach((line) => {
      const text = (line.text || '').trim();
      if (!text) return;

      const bbox = line.bbox || { x0: 0, y0: 0, x1: 100, y1: 20 };
      const left = bbox.x0 * scaleX;
      const top = bbox.y0 * scaleY;
      const width = (bbox.x1 - bbox.x0) * scaleX;
      const height = (bbox.y1 - bbox.y0) * scaleY;
      const fontSizePx = Math.max(10, Math.round(height * 0.85));

      // 1. Invisible selectable span for text search and selection
      const ocrSpan = document.createElement('span');
      ocrSpan.className = 'ocr-text-line';
      ocrSpan.textContent = text;
      ocrSpan.style.position = 'absolute';
      ocrSpan.style.left = `${left}px`;
      ocrSpan.style.top = `${top}px`;
      ocrSpan.style.width = `${width}px`;
      ocrSpan.style.height = `${height}px`;
      ocrSpan.style.fontSize = `${fontSizePx}px`;
      ocrSpan.style.lineHeight = `${height}px`;
      ocrSpan.style.fontFamily = 'sans-serif';
      ocrSpan.style.color = 'transparent';
      ocrSpan.style.userSelect = 'text';
      ocrSpan.style.cursor = 'text';

      ocrLayer.appendChild(ocrSpan);

      // 2. Also register edit block in textEngine if available
      const lineData = {
        pageNum,
        text,
        left,
        top,
        width,
        height,
        fontSizePx,
        pdfFontSize: fontSizePx / 1.25,
        pdfX: left / 1.25,
        pdfY: (cssH - (top + height)) / 1.25,
        fontMeta: {
          primaryFamily: 'Arimo',
          fontFamily: 'sans-serif',
          fontWeight: '400',
          fontStyle: 'normal',
          ascent: 0.8,
          descent: -0.2,
          ttfFile: 'assets/fonts/Arimo-Variable.ttf'
        }
      };

      if (activeDoc && activeDoc.ocrData) {
        activeDoc.ocrData[pageNum].push(lineData);
      }
    });
  }
}
