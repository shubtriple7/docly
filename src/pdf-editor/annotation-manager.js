/**
 * Docly PDF Annotation & Markup Engine
 * Text boxes, shapes (rectangle, ellipse, line, arrow), images, links,
 * sticky notes, signatures (draw/type/upload), stamps, multi-color highlights,
 * ink pen, eraser, and comment list drawer.
 */

import { showInputModal } from '../ui/input-modal.js';
import { normalizePdfLink } from './pdf-link.js';

export class AnnotationManager {
  constructor(store, eventBus, toasts) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.pdfViewer = null;
    this.studyManager = null;

    this.annotations = new Map(); // pageNum -> array of annotations
    this.activeTool = 'select'; // select, hand, text, highlight, ink, eraser
    this.highlightColor = '#fff176'; // default yellow
    this.inkColor = '#d32f2f';
    this.inkWidth = 2;
    this.isDrawing = false;
    this.currentPath = null;
    this.annotationsVisible = true;
    this._stageBound = false;
  }

  setPdfViewer(pdfViewer) {
    this.pdfViewer = pdfViewer;
  }

  setStudyManager(studyManager) {
    this.studyManager = studyManager;
  }

  init() {
    this.bindGlobalKeyboard();
    this.bindPdfCanvasTools();
    if (this.eventBus) {
      this.eventBus.on('page:rendered', ({ pageNum, pageWrapper, scale }) => {
        this.renderAnnotationsForPage(pageNum, pageWrapper, scale);
      });
    }
  }

  bindGlobalKeyboard() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        this.closeAllModals();
      }
    });
  }

  getScale() {
    if (this.pdfViewer && typeof this.pdfViewer.getEffectiveScale === 'function') {
      return this.pdfViewer.getEffectiveScale();
    }
    const zoom = (this.store?.getState?.().zoomLevel || 100) / 100;
    return 1.25 * zoom;
  }

  getActiveDocument() {
    if (!this.store) return null;
    const st = this.store.getState();
    return (st.documents || []).find((d) => d.id === st.activeDocId) || null;
  }

  recordDocAnnotation(annot) {
    const doc = this.getActiveDocument();
    if (!doc) return;
    if (!doc.pdfAnnotations) doc.pdfAnnotations = [];
    doc.pdfAnnotations.push(annot);
    doc.isModified = true;
    this.eventBus?.emit('doc:modified', doc);
  }

  makeDraggable(el, annotRecord = null) {
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.isContentEditable) return;
      if (e.button !== 0) return;
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = parseFloat(el.style.left) || 0;
      const origTop = parseFloat(el.style.top) || 0;
      const page = el.closest('.pdf-page-wrapper');
      const scale = this.getScale();
      const doc = this.getActiveDocument();
      let changed = false;

      const onMove = (ev) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        const nextLeft = Math.max(0, origLeft + dx);
        const nextTop = Math.max(0, origTop + dy);
        el.style.left = `${nextLeft}px`;
        el.style.top = `${nextTop}px`;
        if (annotRecord && page) {
          const h = parseFloat(el.style.height) || el.offsetHeight || 40;
          changed = true;
          annotRecord.pdfX = nextLeft / scale;
          annotRecord.pdfY = (page.clientHeight - (nextTop + h)) / scale;
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (changed && doc) this.eventBus?.emit('doc:modified', doc);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  bindPdfCanvasTools() {
    if (this._stageBound) return;
    const mount = document.getElementById('pdf-pages-mount');
    if (!mount) return;
    this._stageBound = true;

    let dragState = null;

    mount.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (this.activeTool !== 'ink' && this.activeTool !== 'highlight') return;
      const pageWrap = e.target.closest('.pdf-page-wrapper');
      if (!pageWrap) return;

      const pageNum = parseInt(pageWrap.dataset.pageNum || pageWrap.id.replace('pdf-page-', ''), 10) || 1;
      const rect = pageWrap.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
      const scale = this.getScale();

      let annotLayer = pageWrap.querySelector('.page-annot-layer');
      if (!annotLayer) {
        annotLayer = document.createElement('div');
        annotLayer.className = 'page-annot-layer';
        annotLayer.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:30;';
        pageWrap.appendChild(annotLayer);
      }

      if (this.activeTool === 'ink') {
        e.preventDefault();
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'annot-item annot-ink-stroke');
        svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;';
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke', this.inkColor);
        path.setAttribute('stroke-width', String(this.inkWidth));
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('d', `M ${x.toFixed(1)} ${y.toFixed(1)}`);
        svg.appendChild(path);
        annotLayer.appendChild(svg);

        dragState = {
          mode: 'ink',
          pageWrap,
          pageNum,
          rect,
          scale,
          path,
          points: [{ x, y }],
          d: `M ${x.toFixed(1)} ${y.toFixed(1)}`
        };
      } else if (this.activeTool === 'highlight') {
        // Allow native text selection if user clicked inside selectable text, otherwise draw highlight box
        const preview = document.createElement('div');
        preview.className = 'annot-highlight-preview';
        preview.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:4px;height:4px;background:${this.highlightColor};opacity:0.45;pointer-events:none;border-radius:2px;`;
        annotLayer.appendChild(preview);

        dragState = {
          mode: 'highlight',
          pageWrap,
          pageNum,
          rect,
          scale,
          startX: x,
          startY: y,
          preview,
          clickedBlock: e.target.closest('.text-edit-block')
        };
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!dragState) return;
      const x = Math.max(0, Math.min(dragState.rect.width, e.clientX - dragState.rect.left));
      const y = Math.max(0, Math.min(dragState.rect.height, e.clientY - dragState.rect.top));

      if (dragState.mode === 'ink') {
        dragState.d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
        dragState.path.setAttribute('d', dragState.d);
        dragState.points.push({ x, y });
      } else if (dragState.mode === 'highlight') {
        const left = Math.min(dragState.startX, x);
        const top = Math.min(dragState.startY, y);
        const w = Math.abs(x - dragState.startX);
        const h = Math.abs(y - dragState.startY);
        dragState.preview.style.left = `${left}px`;
        dragState.preview.style.top = `${top}px`;
        dragState.preview.style.width = `${Math.max(4, w)}px`;
        dragState.preview.style.height = `${Math.max(4, h)}px`;
      }
    });

    window.addEventListener('pointerup', (_e) => {
      if (!dragState) return;
      const cur = dragState;
      dragState = null;

      if (cur.mode === 'ink' && cur.points.length >= 2) {
        const doc = this.getActiveDocument();
        const pageH = cur.pageWrap.clientHeight;
        const pdfPoints = cur.points.map((pt) => ({
          x: pt.x / cur.scale,
          y: (pageH - pt.y) / cur.scale
        }));
        if (doc) {
          if (!doc.inkStrokes) doc.inkStrokes = [];
          doc.inkStrokes.push({
            id: `ink_${Date.now()}`,
            pageNum: cur.pageNum,
            color: this.inkColor,
            width: this.inkWidth,
            points: pdfPoints
          });
          doc.isModified = true;
          this.eventBus?.emit('doc:modified', doc);
        }
      } else if (cur.mode === 'highlight') {
        const left = parseFloat(cur.preview.style.left);
        const top = parseFloat(cur.preview.style.top);
        const w = parseFloat(cur.preview.style.width);
        const h = parseFloat(cur.preview.style.height);
        cur.preview.remove();

        const pageH = cur.pageWrap.clientHeight;
        let targetLeft = left;
        let targetTop = top;
        let targetW = w;
        let targetH = h;
        let text = '';

        if (w < 8 && h < 8 && cur.clickedBlock) {
          // Single click on a text line block highlights that full line!
          targetLeft = parseFloat(cur.clickedBlock.style.left) || left;
          targetTop = parseFloat(cur.clickedBlock.style.top) || top;
          targetW = parseFloat(cur.clickedBlock.style.width) || 120;
          targetH = parseFloat(cur.clickedBlock.style.height) || 16;
          text = cur.clickedBlock.dataset.currentText || cur.clickedBlock.dataset.originalText || '';
        } else if (w >= 8 || h >= 8) {
          // Collect text from blocks intersecting dragged box
          const blocks = cur.pageWrap.querySelectorAll('.text-edit-block');
          const matched = [];
          blocks.forEach((b) => {
            const bl = parseFloat(b.style.left) || 0;
            const bt = parseFloat(b.style.top) || 0;
            const bw = parseFloat(b.style.width) || 0;
            const bh = parseFloat(b.style.height) || 0;
            if (bl < left + w && bl + bw > left && bt < top + h && bt + bh > top) {
              if (b.dataset.currentText) matched.push(b.dataset.currentText);
            }
          });
          text = matched.join(' ');
        } else {
          return;
        }

        const pdfX = targetLeft / cur.scale;
        const pdfY = (pageH - (targetTop + targetH)) / cur.scale;
        const pdfWidth = targetW / cur.scale;
        const pdfHeight = Math.max(10, targetH / cur.scale);

        if (this.studyManager && typeof this.studyManager.addHighlight === 'function') {
          this.studyManager.addHighlight({
            pageNum: cur.pageNum,
            pdfX,
            pdfY,
            pdfWidth,
            pdfHeight,
            text: text || `Highlighted region (p. ${cur.pageNum})`,
            tag: this.studyManager.activeTag || 'concept'
          });
        }
        if (this.toasts) this.toasts.show('Added highlight', 'success', 1200);
      }
    });
  }

  renderAnnotationsForPage(pageNum, pageWrap, scale) {
    if (!pageWrap) return;
    const doc = this.getActiveDocument();
    if (!doc) return;

    const annots = (doc.pdfAnnotations || []).filter((a) => a.pageNum === pageNum);
    const strokes = (doc.inkStrokes || []).filter((s) => s.pageNum === pageNum);
    if (annots.length === 0 && strokes.length === 0) return;

    let annotLayer = pageWrap.querySelector('.page-annot-layer');
    if (!annotLayer) {
      annotLayer = document.createElement('div');
      annotLayer.className = 'page-annot-layer';
      annotLayer.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:30;';
      pageWrap.appendChild(annotLayer);
    }

    const pageH = pageWrap.clientHeight;
    for (const record of annots) {
      if ([...annotLayer.children].some((item) => item.dataset.annotId === record.id)) continue;
      if (record.type === 'note') {
        this.renderStickyNote(annotLayer, doc, record, record.pdfX * scale, pageH - record.pdfY * scale - 70);
      } else if (record.type === 'shape') {
        this.renderShape(annotLayer, record, scale, pageH);
      }
    }
    strokes.forEach((stroke) => {
      if (annotLayer.querySelector(`[data-annot-id="${stroke.id}"]`)) return;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'annot-item annot-ink-stroke');
      svg.dataset.annotId = stroke.id;
      svg.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;';
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', stroke.color || '#d32f2f');
      path.setAttribute('stroke-width', String(stroke.width || 2));
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      const d = stroke.points
        .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${(pt.x * scale).toFixed(1)} ${(pageH - pt.y * scale).toFixed(1)}`)
        .join(' ');
      path.setAttribute('d', d);
      svg.appendChild(path);
      annotLayer.appendChild(svg);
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
    let page = document.querySelector('.pdf-page-wrapper.active');
    if (!page && this.pdfViewer && this.pdfViewer.visiblePages && this.pdfViewer.visiblePages.size > 0) {
      const pNum = Math.min(...Array.from(this.pdfViewer.visiblePages));
      page = document.getElementById(`pdf-page-${pNum}`);
    }
    if (!page) {
      page = document.querySelector('#pdf-page-1') || document.querySelector('.pdf-page-wrapper');
    }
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
    const pageNum = parseInt(page.dataset.pageNum || page.id.replace('pdf-page-', ''), 10) || 1;
    return { page, annotLayer, pageNum };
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
  insertShape(type = 'rectangle') {
    return this.addShape(type);
  }

  addShape(type = 'rectangle') {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const scale = this.getScale();
    const left = 140;
    const top = 160;
    const width = 180;
    const height = type === 'line' ? 3 : 100;

    const record = {
      id: globalThis.crypto.randomUUID(),
      type: 'shape',
      shapeType: type,
      pageNum: target.pageNum,
      pdfX: left / scale,
      pdfY: (target.page.clientHeight - (top + height)) / scale,
      pdfWidth: width / scale,
      pdfHeight: height / scale
    };
    this.recordDocAnnotation(record);
    this.renderShape(target.annotLayer, record, scale, target.page.clientHeight);
    this.toasts?.show(`Shape (${type}) added`, 'info', 1500);
  }

  renderShape(layer, record, scale, pageHeight) {
    const type = record.shapeType;
    const left = record.pdfX * scale;
    const width = record.pdfWidth * scale;
    const height = record.pdfHeight * scale;
    const top = pageHeight - record.pdfY * scale - height;
    const shape = document.createElement('div');
    shape.dataset.annotId = record.id;
    shape.className = `annot-item annot-shape annot-${type}`;
    shape.style.position = 'absolute';
    shape.style.left = `${left}px`;
    shape.style.top = `${top}px`;
    shape.style.width = `${width}px`;
    shape.style.height = `${height}px`;
    shape.style.border = type === 'line' ? 'none' : '2px solid #0078d4';
    shape.style.background = type === 'line' ? '#0078d4' : 'rgba(0, 120, 212, 0.15)';
    shape.style.borderRadius = type === 'ellipse' ? '50%' : '3px';
    shape.style.pointerEvents = 'auto';
    shape.style.cursor = 'move';

    if (type === 'arrow') {
      const markerId = 'arrow-' + globalThis.crypto.randomUUID();
      shape.innerHTML = `
        <svg width="100%" height="100%" viewBox="0 0 180 100" style="overflow: visible;">
          <defs>
            <marker id="${markerId}" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
              <polygon points="0 0, 10 3.5, 0 7" fill="#0078d4" />
            </marker>
          </defs>
          <line x1="10" y1="50" x2="160" y2="50" stroke="#0078d4" stroke-width="3" marker-end="url(#${markerId})" />
        </svg>
      `;
      shape.style.border = 'none';
      shape.style.background = 'transparent';
    }

    this.makeDraggable(shape, record);
    layer.appendChild(shape);
  }

  // 3. IMAGE ANNOTATION
  insertImage(src = null) {
    if (!src) {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
      input.onchange = (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (ev.target && ev.target.result) {
            this.addImage(String(ev.target.result));
          }
        };
        reader.readAsDataURL(file);
      };
      input.click();
      return;
    }
    return this.addImage(src);
  }

  addImage(src = null) {
    const target = this.getActivePageOverlay();
    if (!target) return;

    const scale = this.getScale();
    const left = 160;
    const top = 140;
    const width = 240;
    const height = 160;

    const imgUrl = src || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160" viewBox="0 0 240 160"><rect width="240" height="160" fill="%23f0f4f8" stroke="%230078d4" stroke-dasharray="4 4"/><text x="120" y="85" text-anchor="middle" fill="%230078d4" font-family="sans-serif" font-size="14">Embedded Image</text></svg>';
    const imgWrap = document.createElement('div');
    imgWrap.className = 'annot-item annot-image';
    imgWrap.style.position = 'absolute';
    imgWrap.style.left = `${left}px`;
    imgWrap.style.top = `${top}px`;
    imgWrap.style.width = `${width}px`;
    imgWrap.style.height = `${height}px`;
    imgWrap.style.pointerEvents = 'auto';
    imgWrap.style.cursor = 'move';
    const imgEl = document.createElement('img');
    imgEl.src = imgUrl;
    imgEl.style.cssText = 'width: 100%; height: 100%; object-fit: contain; border-radius: 4px;';
    imgWrap.appendChild(imgEl);

    const record = {
      id: `img_${Date.now()}`,
      type: 'image',
      dataUrl: imgUrl,
      pageNum: target.pageNum,
      pdfX: left / scale,
      pdfY: (target.page.clientHeight - (top + height)) / scale,
      pdfWidth: width / scale,
      pdfHeight: height / scale
    };
    this.recordDocAnnotation(record);
    this.makeDraggable(imgWrap, record);

    target.annotLayer.appendChild(imgWrap);
    if (this.toasts) this.toasts.show('Image placed on PDF', 'success', 1500);
  }

  // 4. LINK ANNOTATION
  async insertLink(url = null) {
    if (!url) {
      const entered = await showInputModal({
        title: 'Insert Hyperlink',
        label: 'Target URL:',
        placeholder: 'https://example.com',
        defaultValue: 'https://',
        confirmText: 'Insert Link'
      });
      if (!entered || entered.trim() === '' || entered.trim() === 'https://') return;
      url = entered.trim();
    }
    return this.addLink(url);
  }

  addLink(url = 'https://example.com') {
    url = normalizePdfLink(url);
    if (!url) {
      this.toasts?.show('Enter an HTTP or HTTPS link without credentials.', 'warning');
      return;
    }
    const target = this.getActivePageOverlay();
    if (!target) return;

    const scale = this.getScale();
    const left = 120;
    const top = 220;

    const link = document.createElement('a');
    link.className = 'annot-item annot-link';
    link.href = url;
    link.rel = 'noopener noreferrer';
    link.addEventListener('click', (event) => event.preventDefault());
    link.title = 'Opens in a PDF viewer after export';
    link.style.position = 'absolute';
    link.style.left = `${left}px`;
    link.style.top = `${top}px`;
    link.style.padding = '4px 8px';
    link.style.background = 'rgba(0, 120, 212, 0.15)';
    link.style.border = '1px solid #0078d4';
    link.style.borderRadius = '3px';
    link.style.color = '#0078d4';
    link.style.fontSize = '12px';
    link.style.pointerEvents = 'auto';
    link.style.textDecoration = 'none';
    link.textContent = `Link: ${url}`;

    const record = {
      id: `link_${Date.now()}`,
      type: 'link',
      url,
      pageNum: target.pageNum,
      pdfX: left / scale,
      pdfY: (target.page.clientHeight - (top + 24)) / scale,
      pdfWidth: 160 / scale,
      pdfHeight: 24 / scale
    };
    this.recordDocAnnotation(record);
    this.makeDraggable(link, record);

    target.annotLayer.appendChild(link);
    if (this.toasts) this.toasts.show('Hyperlink annotation created', 'success', 1500);
  }

  // 5. STICKY NOTE ANNOTATION
  insertStickyNote(_x = 100, _y = 150, text = 'Review note: check terminology.') {
    return this.addStickyNote(text);
  }

  addStickyNote(text = 'Review note: check terminology.') {
    const target = this.getActivePageOverlay();
    const doc = this.getActiveDocument();
    if (!target || !doc) return;

    const scale = this.getScale();
    const left = 80;
    const top = 100;
    const record = {
      id: globalThis.crypto.randomUUID(),
      type: 'note',
      text,
      pageNum: target.pageNum,
      pdfX: left / scale,
      pdfY: (target.page.clientHeight - (top + 70)) / scale
    };
    this.recordDocAnnotation(record);
    this.renderStickyNote(target.annotLayer, doc, record, left, top);
    this.toasts?.show('Sticky note placed on page', 'info', 1500);
  }

  renderStickyNote(layer, doc, record, left, top) {
    const note = document.createElement('div');
    note.dataset.annotId = record.id;
    note.className = 'annot-item annot-sticky-note';
    note.style.position = 'absolute';
    note.style.left = `${left}px`;
    note.style.top = `${top}px`;
    note.style.width = `200px`;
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

    const changed = () => {
      doc.isModified = true;
      this.eventBus?.emit('doc:modified', doc);
    };
    const editable = note.querySelector('[contenteditable]');
    editable.textContent = record.text;
    editable.addEventListener('input', () => {
      record.text = editable.textContent;
      changed();
    });
    note.querySelector('button').addEventListener('click', () => {
      doc.pdfAnnotations = doc.pdfAnnotations.filter((item) => item.id !== record.id);
      note.remove();
      changed();
    });
    this.makeDraggable(note, record);
    layer.appendChild(note);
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
