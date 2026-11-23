/**
 * Docly PDF In-Place Text Engine
 * Line grouping, baseline positioning, metric-matched inline editing, and state-backed commits.
 */

import { ColorSampler } from './color-sampler.js';
import { FontResolver } from './font-resolver.js';
import { MaskManager } from './mask-manager.js';

export class TextEngine {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.activeEditors = new Map();
  }

  buildTextOverlay(pageWrap, overlay, canvas, textContent, pageNum, viewport, page) {
    if (!textContent || !textContent.items) return;

    const maskManager = new MaskManager(overlay, this.store);
    const rawItems = [];

    textContent.items.forEach((item) => {
      const text = item.str;
      if (!text || (!text.trim() && text !== ' ')) return;

      const tx = item.transform;
      // Convert baseline coordinates (tx[4], tx[5]) to viewport coordinates
      const [x, y] = viewport.convertToViewportPoint(tx[4], tx[5]);
      const pdfFontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);
      const fontSizePx = pdfFontSize * viewport.scale;

      const width = item.width ? item.width * viewport.scale : text.length * fontSizePx * 0.55;
      const height = fontSizePx * 1.25;
      const top = y - height + 2;

      const fontMeta = FontResolver.resolveFont(item, page, textContent);

      rawItems.push({
        text,
        left: x,
        top,
        baselineY: y,
        width,
        height,
        pdfX: tx[4],
        pdfY: tx[5],
        fontSizePx,
        pdfFontSize,
        fontFamily: fontMeta.fontFamily,
        fontWeight: fontMeta.fontWeight,
        fontStyle: fontMeta.isItalic ? 'italic' : 'normal',
        isBold: fontMeta.isBold,
        isItalic: fontMeta.isItalic
      });
    });

    // Sort items top-to-bottom, left-to-right
    rawItems.sort((a, b) => {
      if (Math.abs(a.top - b.top) > 5) return a.top - b.top;
      return a.left - b.left;
    });

    // Group adjacent items on the same baseline into unified lines
    const lines = [];
    let curLine = null;

    rawItems.forEach((item) => {
      if (!curLine) {
        curLine = { ...item, parts: [item.text] };
        return;
      }

      const sameBaseline = Math.abs(item.baselineY - curLine.baselineY) < 4;
      const gap = item.left - (curLine.left + curLine.width);
      const closeGap = gap < 28 && gap > -10;

      if (sameBaseline && closeGap) {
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

    // Create interactive blocks for each line
    lines.forEach((line) => {
      const fullText = line.parts.join('');
      if (!fullText.trim()) return;

      const sampledBg = ColorSampler.sampleBackground(
        canvas,
        line.left,
        line.top,
        line.width,
        line.height
      );
      const sampledText = ColorSampler.sampleTextColor(
        canvas,
        line.left,
        line.top,
        line.width,
        line.height,
        sampledBg
      );

      const lineId = `line_${pageNum}_${Math.round(line.pdfX)}_${Math.round(line.pdfY)}`;

      const block = document.createElement('div');
      block.className = 'text-edit-block';
      block.id = lineId;
      block.style.left = `${Math.max(0, line.left - 2)}px`;
      block.style.top = `${Math.max(0, line.top - 1)}px`;
      block.style.width = `${Math.max(line.width + 6, 24)}px`;
      block.style.height = `${Math.max(line.height + 2, 16)}px`;
      block.title = 'Click to edit text inline';
      block.dataset.currentText = fullText;

      block.addEventListener('click', (e) => {
        const state = this.store.getState();
        if (state.activePdfTool !== 'edit') return;
        e.stopPropagation();
        this.startInPlaceEdit(
          block,
          line,
          fullText,
          sampledBg,
          sampledText,
          pageNum,
          viewport,
          maskManager
        );
      });

      overlay.appendChild(block);
    });
  }

  startInPlaceEdit(
    block,
    line,
    originalText,
    sampledBg,
    sampledText,
    pageNum,
    viewport,
    maskManager
  ) {
    if (block.classList.contains('editing')) return;
    block.classList.add('editing');
    block.innerHTML = '';

    // Adobe Acrobat 4-corner bounding box handles
    ['tl', 'tr', 'bl', 'br'].forEach((corner) => {
      const h = document.createElement('div');
      h.className = `adobe-handle ${corner}`;
      block.appendChild(h);
    });

    const currentVal = block.dataset.currentText || originalText;

    // In-place contenteditable element matching baseline & metrics
    const editor = document.createElement('div');
    editor.className = 'inline-text-editor';
    editor.contentEditable = 'true';
    editor.spellcheck = false;
    editor.textContent = currentVal;

    editor.style.fontFamily = line.fontFamily;
    editor.style.fontSize = `${line.fontSizePx}px`;
    editor.style.fontWeight = line.fontWeight;
    editor.style.fontStyle = line.fontStyle;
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

    // Place caret at end without selecting all (avoids erasing text on typing)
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

      const lineId = block.id;

      if (val !== originalText) {
        const editData = {
          lineId,
          pageNum,
          left: line.left - 2,
          top: line.top - 1,
          width: line.width + 6,
          height: line.height + 2,
          pdfX: line.pdfX,
          pdfY: line.pdfY,
          maskBg: sampledBg,
          color: sampledText,
          fontSizePx: line.fontSizePx,
          pdfFontSize: line.pdfFontSize,
          fontFamily: line.fontFamily,
          fontWeight: line.fontWeight,
          fontStyle: line.fontStyle,
          text: val,
          originalText
        };

        // Render visual mask
        maskManager.renderMask(editData);

        // Record undoable action into store
        this.store.pushAction({
          description: `Edit text on page ${pageNum}`,
          undo: () => {
            block.dataset.currentText = originalText;
            maskManager.removeMask(lineId);
            this.eventBus.emit('doc:modified');
          },
          redo: () => {
            block.dataset.currentText = val;
            maskManager.renderMask(editData);
            this.eventBus.emit('doc:modified');
          }
        });

        this.eventBus.emit('edit:committed', editData);
        this.eventBus.emit('doc:modified');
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
}
