/**
 * Docly Student Study Engine
 * Meaningful color-coded highlights (Concept, 5/10 Marks, Trap/Warning, Formula, Doubt).
 * Coordinates stored strictly in PDF points for scale-invariant zoom and export.
 * Supports custom tag renaming, recoloring, persistence, and pdf-lib export baking.
 */

export const DEFAULT_HIGHLIGHT_TAGS = {
  concept: { id: 'concept', label: 'Concept', color: '#ffeb3b', textColor: '#000000' },
  marks: { id: 'marks', label: '5/10 Marks', color: '#4caf50', textColor: '#ffffff' },
  warning: { id: 'warning', label: 'Trap/Warning', color: '#f44336', textColor: '#ffffff' },
  formula: { id: 'formula', label: 'Formula', color: '#2196f3', textColor: '#ffffff' },
  doubt: { id: 'doubt', label: 'Doubt', color: '#9c27b0', textColor: '#ffffff' }
};

export class StudyManager {
  constructor(store, eventBus, toasts = null) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.pdfViewer = null;

    // Load or initialize customizable tags
    this.tags = this.loadCustomTags();

    // Map: docId -> Map(highlightId -> highlight)
    this.docHighlights = new Map();
    this.activeTool = null; // 'highlight' or null
    this.activeTag = 'concept';

    this.bindEvents();
  }

  setPdfViewer(pdfViewer) {
    this.pdfViewer = pdfViewer;
  }

  loadCustomTags() {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem('docly_study_tags');
        if (saved) {
          const parsed = JSON.parse(saved);
          return { ...DEFAULT_HIGHLIGHT_TAGS, ...parsed };
        }
      }
    } catch (err) {
      console.warn('Failed loading custom study tags from storage:', err);
    }
    return JSON.parse(JSON.stringify(DEFAULT_HIGHLIGHT_TAGS));
  }

  saveCustomTags() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('docly_study_tags', JSON.stringify(this.tags));
      }
    } catch (err) {
      console.warn('Failed saving custom study tags:', err);
    }
  }

  getTags() {
    return this.tags;
  }

  getTag(tagId) {
    return this.tags[tagId] || this.tags['concept'] || DEFAULT_HIGHLIGHT_TAGS.concept;
  }

  renameTag(tagId, newLabel) {
    if (!this.tags[tagId] || !newLabel) return false;
    this.tags[tagId].label = String(newLabel).trim();
    this.saveCustomTags();
    this.eventBus.emit('study:tags-updated', this.tags);
    if (this.toasts) this.toasts.show(`Tag renamed to "${this.tags[tagId].label}"`, 'info', 1500);
    return true;
  }

  setTagColor(tagId, newHexColor) {
    if (!this.tags[tagId] || !newHexColor) return false;
    this.tags[tagId].color = newHexColor;
    this.saveCustomTags();
    this.eventBus.emit('study:tags-updated', this.tags);
    this.refreshAllVisibleHighlights();
    if (this.toasts) this.toasts.show(`Tag color updated`, 'info', 1500);
    return true;
  }

  resetTagsToDefault() {
    this.tags = JSON.parse(JSON.stringify(DEFAULT_HIGHLIGHT_TAGS));
    this.saveCustomTags();
    this.eventBus.emit('study:tags-updated', this.tags);
    this.refreshAllVisibleHighlights();
    if (this.toasts) this.toasts.show('Study tags reset to defaults', 'info', 1500);
  }

  bindEvents() {
    if (this.eventBus) {
      this.eventBus.on('page:rendered', ({ pageNum, pageWrapper, scale }) => {
        this.renderHighlightsForPage(pageNum, pageWrapper, scale);
      });

      this.eventBus.on('document:changed', ({ docId }) => {
        this.refreshAllVisibleHighlights();
      });
    }
  }

  getActiveDocId() {
    if (this.store && typeof this.store.getState === 'function') {
      const state = this.store.getState();
      return state.activeDocId || 'default-doc';
    }
    return 'default-doc';
  }

  getDocHighlightMap(docId = null) {
    const id = docId || this.getActiveDocId();
    if (!this.docHighlights.has(id)) {
      this.docHighlights.set(id, new Map());
    }
    return this.docHighlights.get(id);
  }

  /**
   * Add a highlight using pure PDF points coordinates.
   */
  addHighlight({
    pageNum,
    pdfX,
    pdfY,
    pdfWidth,
    pdfHeight,
    text = '',
    tag = 'concept',
    note = '',
    docId = null
  }) {
    const targetDocId = docId || this.getActiveDocId();
    const map = this.getDocHighlightMap(targetDocId);

    const id = `hl_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const highlight = {
      id,
      docId: targetDocId,
      pageNum: Number(pageNum) || 1,
      pdfX: Number(pdfX) || 0,
      pdfY: Number(pdfY) || 0,
      pdfWidth: Math.max(4, Number(pdfWidth) || 50),
      pdfHeight: Math.max(4, Number(pdfHeight) || 14),
      text: String(text || '').trim(),
      tag: this.tags[tag] ? tag : 'concept',
      note: String(note || ''),
      createdAt: Date.now()
    };

    map.set(id, highlight);
    this.syncDocumentHighlightsToStore(targetDocId);

    // Push Undo / Redo action
    if (this.store && typeof this.store.pushAction === 'function') {
      this.store.pushAction({
        description: `Add ${this.getTag(highlight.tag).label} highlight on page ${highlight.pageNum}`,
        undo: () => this.removeHighlight(id, targetDocId, false),
        redo: () => {
          map.set(id, highlight);
          this.syncDocumentHighlightsToStore(targetDocId);
          this.refreshAllVisibleHighlights();
          this.eventBus.emit('highlight:added', highlight);
        }
      });
    }

    this.renderHighlightOnDOM(highlight);
    this.eventBus.emit('highlight:added', highlight);
    return highlight;
  }

  removeHighlight(id, docId = null, pushUndo = true) {
    const targetDocId = docId || this.getActiveDocId();
    const map = this.getDocHighlightMap(targetDocId);
    const existing = map.get(id);
    if (!existing) return false;

    if (pushUndo && this.store && typeof this.store.pushAction === 'function') {
      this.store.pushAction({
        description: `Delete highlight on page ${existing.pageNum}`,
        undo: () => {
          map.set(id, existing);
          this.syncDocumentHighlightsToStore(targetDocId);
          this.refreshAllVisibleHighlights();
          this.eventBus.emit('highlight:added', existing);
        },
        redo: () => this.removeHighlight(id, targetDocId, false)
      });
    }

    map.delete(id);
    this.syncDocumentHighlightsToStore(targetDocId);

    // Remove from DOM if present
    const el = document.getElementById(`docly-hl-${id}`);
    if (el) el.remove();

    this.eventBus.emit('highlight:removed', id);
    if (this.toasts) this.toasts.show('Highlight removed', 'info', 1200);
    return true;
  }

  updateHighlight(id, updates = {}, docId = null) {
    const targetDocId = docId || this.getActiveDocId();
    const map = this.getDocHighlightMap(targetDocId);
    const existing = map.get(id);
    if (!existing) return null;

    const previousState = { ...existing };
    const updated = { ...existing, ...updates };
    map.set(id, updated);
    this.syncDocumentHighlightsToStore(targetDocId);

    if (this.store && typeof this.store.pushAction === 'function') {
      this.store.pushAction({
        description: `Update highlight on page ${existing.pageNum}`,
        undo: () => {
          map.set(id, previousState);
          this.syncDocumentHighlightsToStore(targetDocId);
          this.renderHighlightOnDOM(previousState);
          this.eventBus.emit('highlight:updated', previousState);
        },
        redo: () => {
          map.set(id, updated);
          this.syncDocumentHighlightsToStore(targetDocId);
          this.renderHighlightOnDOM(updated);
          this.eventBus.emit('highlight:updated', updated);
        }
      });
    }

    this.renderHighlightOnDOM(updated);
    this.eventBus.emit('highlight:updated', updated);
    return updated;
  }

  getAllHighlights(docId = null) {
    if (docId) {
      const map = this.getDocHighlightMap(docId);
      return Array.from(map.values()).sort((a, b) => a.pageNum - b.pageNum || a.pdfY - b.pdfY);
    }
    const activeMap = this.getDocHighlightMap(this.getActiveDocId());
    if (activeMap.size > 0) {
      return Array.from(activeMap.values()).sort((a, b) => a.pageNum - b.pageNum || a.pdfY - b.pdfY);
    }
    // Fallback: collect from all documents
    const all = [];
    this.docHighlights.forEach((map) => {
      map.forEach((hl) => all.push(hl));
    });
    return all.sort((a, b) => a.pageNum - b.pageNum || a.pdfY - b.pdfY);
  }

  getHighlightsByPage(pageNum, docId = null) {
    const map = this.getDocHighlightMap(docId);
    return Array.from(map.values()).filter((h) => Number(h.pageNum) === Number(pageNum));
  }

  syncDocumentHighlightsToStore(docId) {
    if (!this.store || typeof this.store.getState !== 'function') return;
    const state = this.store.getState();
    const doc = (state.documents || []).find((d) => d.id === docId);
    if (doc) {
      doc.highlights = this.getAllHighlights(docId);
    }
  }

  /**
   * Transforms PDF point coordinates to DOM pixel coordinates according to viewport scale
   */
  renderHighlightsForPage(pageNum, pageWrapper = null, scale = null, docId = null) {
    const pNum = Number(pageNum);
    const wrapper = pageWrapper || document.getElementById(`pdf-page-${pNum}`) || document.querySelector(`.pdf-page-wrapper[data-page-number="${pNum}"]`);
    if (!wrapper) return;

    let annotLayer = wrapper.querySelector('.page-highlight-layer');
    if (!annotLayer) {
      annotLayer = document.createElement('div');
      annotLayer.className = 'page-highlight-layer';
      annotLayer.style.position = 'absolute';
      annotLayer.style.top = '0';
      annotLayer.style.left = '0';
      annotLayer.style.width = '100%';
      annotLayer.style.height = '100%';
      annotLayer.style.pointerEvents = 'none';
      annotLayer.style.zIndex = '25';
      wrapper.appendChild(annotLayer);
    }

    // Clean existing highlights in this page layer
    annotLayer.innerHTML = '';

    const targetDocId = docId || this.getActiveDocId();
    const highlights = this.getHighlightsByPage(pNum, targetDocId);
    const effectiveScale = scale || (this.pdfViewer && typeof this.pdfViewer.getEffectiveScale === 'function' ? this.pdfViewer.getEffectiveScale() : 1.25);

    highlights.forEach((hl) => {
      this.drawHighlightBox(hl, annotLayer, wrapper, effectiveScale);
    });
  }

  drawHighlightBox(hl, annotLayer, pageWrapper, scale) {
    const tagInfo = this.getTag(hl.tag);
    const color = tagInfo.color || '#ffeb3b';

    const domX = hl.pdfX * scale;
    const pageH = pageWrapper.clientHeight || (pageWrapper.style.height ? parseFloat(pageWrapper.style.height) : 792);
    // PDF origin (0,0) is bottom-left; DOM is top-left
    const domY = pageH - (hl.pdfY + hl.pdfHeight) * scale;
    const domW = hl.pdfWidth * scale;
    const domH = hl.pdfHeight * scale;

    const box = document.createElement('div');
    box.id = `docly-hl-${hl.id}`;
    box.className = `docly-study-highlight tag-${hl.tag}`;
    box.style.position = 'absolute';
    box.style.left = `${domX}px`;
    box.style.top = `${domY}px`;
    box.style.width = `${domW}px`;
    box.style.height = `${domH}px`;
    box.style.backgroundColor = color;
    box.style.opacity = '0.38';
    box.style.borderRadius = '2px';
    box.style.pointerEvents = 'auto';
    box.style.cursor = 'pointer';
    box.title = `${tagInfo.label}: ${hl.text || ''}${hl.note ? `\nNote: ${hl.note}` : ''}`;

    box.addEventListener('mouseenter', () => {
      box.style.opacity = '0.65';
    });
    box.addEventListener('mouseleave', () => {
      box.style.opacity = '0.38';
    });

    box.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showHighlightDetailPopup(hl, box);
    });

    annotLayer.appendChild(box);
  }

  renderHighlightOnDOM(hl) {
    const wrapper = document.getElementById(`pdf-page-${hl.pageNum}`) || document.querySelector(`.pdf-page-wrapper[data-page-number="${hl.pageNum}"]`);
    if (!wrapper) return;
    const scale = this.pdfViewer && typeof this.pdfViewer.getEffectiveScale === 'function' ? this.pdfViewer.getEffectiveScale() : 1.25;
    let annotLayer = wrapper.querySelector('.page-highlight-layer');
    if (!annotLayer) {
      this.renderHighlightsForPage(hl.pageNum, wrapper, scale);
      return;
    }
    const existing = document.getElementById(`docly-hl-${hl.id}`);
    if (existing) existing.remove();
    this.drawHighlightBox(hl, annotLayer, wrapper, scale);
  }

  refreshAllVisibleHighlights() {
    document.querySelectorAll('.pdf-page-wrapper').forEach((wrap) => {
      const pageNum = parseInt(wrap.getAttribute('data-page-number') || wrap.id.replace('pdf-page-', ''), 10);
      if (pageNum) {
        this.renderHighlightsForPage(pageNum, wrap);
      }
    });
  }

  showHighlightDetailPopup(hl, targetEl) {
    // Remove any open popup
    document.querySelectorAll('.docly-hl-popup').forEach((p) => p.remove());

    const rect = targetEl.getBoundingClientRect();
    const tagInfo = this.getTag(hl.tag);

    const popup = document.createElement('div');
    popup.className = 'docly-hl-popup';
    popup.style.position = 'fixed';
    popup.style.top = `${Math.min(window.innerHeight - 200, rect.bottom + 6)}px`;
    popup.style.left = `${Math.max(16, Math.min(window.innerWidth - 320, rect.left))}px`;
    popup.style.width = '290px';
    popup.style.zIndex = '9999';
    popup.style.background = '#ffffff';
    popup.style.border = '1px solid #cbd5e1';
    popup.style.borderRadius = '6px';
    popup.style.boxShadow = '0 10px 25px -5px rgba(0, 0, 0, 0.2)';
    popup.style.padding = '12px';
    popup.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    const tagsOptions = Object.values(this.tags).map((t) => `
      <option value="${t.id}" ${t.id === hl.tag ? 'selected' : ''}>${t.label}</option>
    `).join('');

    popup.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <div style="display: flex; align-items: center; gap: 6px;">
          <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: ${tagInfo.color};"></span>
          <select id="hl-popup-tag" style="font-size: 11px; font-weight: 600; border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px 4px;">
            ${tagsOptions}
          </select>
        </div>
        <button id="hl-popup-close" style="border: none; background: transparent; font-size: 14px; cursor: pointer; color: #64748b;">&times;</button>
      </div>
      <div style="font-size: 11px; color: #334155; margin-bottom: 6px; max-height: 50px; overflow-y: auto; font-style: italic; background: #f8fafc; padding: 4px 6px; border-radius: 3px;">
        "${hl.text ? (hl.text.length > 90 ? hl.text.substring(0, 90) + '...' : hl.text) : 'Selected highlight'}"
      </div>
      <textarea id="hl-popup-note" placeholder="Add study note or exam summary..." style="width: 100%; height: 50px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px; padding: 6px; box-sizing: border-box; resize: none; margin-bottom: 8px;">${hl.note || ''}</textarea>
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <button id="hl-popup-delete" style="font-size: 11px; color: #dc2626; background: #fee2e2; border: 1px solid #fca5a5; padding: 3px 8px; border-radius: 4px; cursor: pointer;">Delete</button>
        <button id="hl-popup-save" style="font-size: 11px; color: #ffffff; background: #0078d4; border: none; padding: 3px 12px; border-radius: 4px; font-weight: 500; cursor: pointer;">Save</button>
      </div>
    `;

    document.body.appendChild(popup);

    popup.querySelector('#hl-popup-close').addEventListener('click', () => popup.remove());
    popup.querySelector('#hl-popup-delete').addEventListener('click', () => {
      this.removeHighlight(hl.id);
      popup.remove();
    });
    popup.querySelector('#hl-popup-save').addEventListener('click', () => {
      const newTag = popup.querySelector('#hl-popup-tag').value;
      const newNote = popup.querySelector('#hl-popup-note').value;
      this.updateHighlight(hl.id, { tag: newTag, note: newNote });
      popup.remove();
      if (this.toasts) this.toasts.show('Highlight updated', 'success', 1200);
    });

    const closeHandler = (e) => {
      if (!popup.contains(e.target) && e.target !== targetEl) {
        popup.remove();
        window.removeEventListener('pointerdown', closeHandler);
      }
    };
    setTimeout(() => window.addEventListener('pointerdown', closeHandler), 50);
  }

  /**
   * Converts current DOM selection into high-precision PDF coordinates and creates highlight.
   */
  highlightCurrentSelection(tag = 'concept', note = '') {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
      if (this.toasts) this.toasts.show('Select text in the PDF first to highlight', 'warning', 1800);
      return null;
    }

    const range = selection.getRangeAt(0);
    const rects = range.getClientRects();
    if (!rects || rects.length === 0) return null;

    // Find the enclosing PDF page wrapper
    let node = range.commonAncestorContainer;
    while (node && (!node.classList || !node.classList.contains('pdf-page-wrapper'))) {
      node = node.parentElement;
    }

    const pageWrapper = node || document.querySelector('.pdf-page-wrapper.active') || document.querySelector('#pdf-page-1');
    if (!pageWrapper) {
      if (this.toasts) this.toasts.show('Could not locate PDF page for selection', 'error', 1800);
      return null;
    }

    const pageNum = parseInt(pageWrapper.getAttribute('data-page-number') || pageWrapper.id.replace('pdf-page-', ''), 10) || 1;
    const pageBox = pageWrapper.getBoundingClientRect();
    const scale = this.pdfViewer && typeof this.pdfViewer.getEffectiveScale === 'function' ? this.pdfViewer.getEffectiveScale() : 1.25;

    const selectedText = selection.toString();
    const createdHighlights = [];

    // Create a highlight for each line/client-rect
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (r.width < 3 || r.height < 3) continue;

      const domX = r.left - pageBox.left;
      const domY = r.top - pageBox.top;
      const domW = r.width;
      const domH = r.height;

      const pdfX = domX / scale;
      const pdfY = (pageWrapper.clientHeight - (domY + domH)) / scale;
      const pdfWidth = domW / scale;
      const pdfHeight = domH / scale;

      const hl = this.addHighlight({
        pageNum,
        pdfX,
        pdfY,
        pdfWidth,
        pdfHeight,
        text: i === 0 ? selectedText : '',
        tag,
        note: i === 0 ? note : ''
      });
      createdHighlights.push(hl);
    }

    selection.removeAllRanges();
    if (this.toasts) this.toasts.show(`Highlighted as ${this.getTag(tag).label}`, 'success', 1500);
    return createdHighlights[0] || null;
  }

  jumpToHighlight(id) {
    const all = this.getAllHighlights();
    const hl = all.find((h) => h.id === id);
    if (!hl) return false;

    if (this.pdfViewer && typeof this.pdfViewer.scrollToPage === 'function') {
      this.pdfViewer.scrollToPage(hl.pageNum);
    } else {
      const pageEl = document.getElementById(`pdf-page-${hl.pageNum}`);
      if (pageEl) pageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    setTimeout(() => {
      const el = document.getElementById(`docly-hl-${hl.id}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('flash-highlight-target');
        setTimeout(() => el.classList.remove('flash-highlight-target'), 2000);
      }
    }, 250);
    return true;
  }

  /**
   * Bakes highlights into pdf-lib PDFDocument as real PDF annotations / colored boxes
   */
  exportHighlightsToPdf(pdfDoc) {
    if (!pdfDoc) return;
    const PDFLib = window.PDFLib || (typeof require !== 'undefined' ? require('pdf-lib') : null);
    if (!PDFLib) return;

    const { rgb } = PDFLib;
    const pages = pdfDoc.getPages();
    const allHighlights = this.getAllHighlights();

    function hexToRgb(hex) {
      let c = hex.replace('#', '');
      if (c.length === 3) c = c.split('').map((x) => x + x).join('');
      const num = parseInt(c, 16);
      return {
        r: ((num >> 16) & 255) / 255,
        g: ((num >> 8) & 255) / 255,
        b: (num & 255) / 255
      };
    }

    allHighlights.forEach((hl) => {
      const pageIdx = hl.pageNum - 1;
      if (pageIdx < 0 || pageIdx >= pages.length) return;
      const page = pages[pageIdx];
      const tagInfo = this.getTag(hl.tag);
      const color = hexToRgb(tagInfo.color || '#ffeb3b');

      page.drawRectangle({
        x: hl.pdfX,
        y: hl.pdfY,
        width: hl.pdfWidth,
        height: hl.pdfHeight,
        color: rgb(color.r, color.g, color.b),
        opacity: 0.35
      });
    });
  }
}
