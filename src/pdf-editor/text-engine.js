/**
 * Docly PDF In-Place Text Engine
 * Line grouping, paragraph reflow, baseline positioning, metric-matched inline editing,
 * and state-backed commits with shared WYSIWYG rendering.
 */

import { ColorSampler } from './color-sampler.js';
import { FontResolver } from './font-resolver.js';
import { MetricMatcher } from './metric-matcher.js';
import { MaskManager } from './mask-manager.js';

export class TextEngine {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.activeEditors = new Map();
    this.paragraphs = new Map(); // pageNum -> Array of paragraph objects
    this.lastActiveBlock = null;
    this.spellcheckEnabled = false;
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
      const [vx, vy] = viewport.convertToViewportPoint(tx[4], tx[5]);
      const pdfFontSize = Math.sqrt(tx[0] * tx[0] + tx[1] * tx[1]);
      const fontSizePx = pdfFontSize * viewport.scale;

      const rotationRad = Math.atan2(tx[1], tx[0]);
      const rotationDeg = Math.round(((rotationRad * 180) / Math.PI) * 10) / 10;

      const width = item.width ? item.width * viewport.scale : text.length * fontSizePx * 0.55;
      const height = fontSizePx * 1.25;

      const fontMeta = FontResolver.resolveFont(item, page, textContent);
      const top = MetricMatcher.getTopFromBaseline(vy, fontSizePx, fontMeta.ascent);

      rawItems.push({
        text,
        left: vx,
        top,
        baselineY: vy,
        width,
        height,
        pdfX: tx[4],
        pdfY: tx[5],
        fontSizePx,
        pdfFontSize,
        rotationRad,
        rotationDeg,
        fontMeta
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
        if (item.fontMeta.isBold) curLine.fontMeta.isBold = true;
      } else {
        lines.push(curLine);
        curLine = { ...item, parts: [item.text] };
      }
    });
    if (curLine) lines.push(curLine);

    // Detect paragraphs (lines sharing same left edge & uniform line spacing)
    const pageParas = this.detectParagraphs(lines, pageNum);
    this.paragraphs.set(pageNum, pageParas);

    const state = this.store.getState();
    const activeDoc = state.documents.find((doc) => doc.id === state.activeDocId);
    const savedEdits = new Map((activeDoc?.edits?.[pageNum] || []).map((edit) => [edit.lineId, edit]));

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

      // Metric matching for exact width and letter-spacing
      const metrics = MetricMatcher.matchMetrics(
        fullText,
        line.width,
        line.fontMeta.primaryFamily,
        line.fontSizePx,
        line.fontMeta.fontWeight,
        line.fontMeta.fontStyle
      );

      line.fontSizePx = metrics.fontSizePx;
      line.letterSpacingPx = metrics.letterSpacingPx;
      line.top = MetricMatcher.getTopFromBaseline(
        line.baselineY,
        metrics.fontSizePx,
        line.fontMeta.ascent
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
      block.dataset.originalText = fullText;
      block.dataset.pageNum = String(pageNum);
      block.dataset.lineId = lineId;
      block.dataset.fontFamily = line.fontMeta.fontFamily;
      block.dataset.primaryFamily = line.fontMeta.primaryFamily;
      block.dataset.fontWeight = line.fontMeta.fontWeight;
      block.dataset.fontStyle = line.fontMeta.fontStyle;
      block.dataset.fontSizePx = String(metrics.fontSizePx);
      block.dataset.letterSpacingPx = String(metrics.letterSpacingPx);
      block.dataset.ttfFile = line.fontMeta.ttfFile;
      block.dataset.pdfFontSize = String(line.pdfFontSize);
      block.dataset.pdfX = String(line.pdfX);
      block.dataset.pdfY = String(line.pdfY);
      block.dataset.sampledBg = sampledBg;
      block.dataset.sampledText = sampledText;

      if (line.rotationDeg && Math.abs(line.rotationDeg) > 0.5) {
        block.style.transform = `rotate(${-line.rotationDeg}deg)`;
        block.style.transformOrigin = '0 0';
        block.dataset.rotationDeg = String(line.rotationDeg);
      }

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
          maskManager,
          e.clientX,
          e.clientY
        );
      });

      const saved = savedEdits.get(lineId);
      if (saved && typeof saved.text === 'string') {
        const scale = saved.fontSizePx > 0 ? metrics.fontSizePx / saved.fontSizePx : 1;
        block.dataset.currentText = saved.text;
        maskManager.renderMask({
          ...saved,
          left: parseFloat(block.style.left),
          top: parseFloat(block.style.top),
          width: saved.width * scale,
          height: saved.height * scale,
          fontSizePx: saved.fontSizePx * scale,
          letterSpacingPx: saved.letterSpacingPx * scale
        });
      }
      overlay.appendChild(block);
    });
  }

  /**
   * Group lines into logical paragraph blocks.
   */
  detectParagraphs(lines, pageNum) {
    const paras = [];
    let curPara = null;

    lines.forEach((line) => {
      if (!curPara) {
        curPara = {
          id: `para_${pageNum}_0`,
          left: line.left,
          maxWidth: line.width,
          pdfFontSize: line.pdfFontSize,
          lines: [line]
        };
        return;
      }

      const prevLine = curPara.lines[curPara.lines.length - 1];
      const sameLeft = Math.abs(line.left - curPara.left) <= 6;
      const sameFontSize = Math.abs(line.pdfFontSize - curPara.pdfFontSize) <= 1.0;
      const lineGapPt = Math.abs(line.pdfY - prevLine.pdfY);
      const consistentGap = lineGapPt > 0 && lineGapPt <= line.pdfFontSize * 1.55;

      if (sameLeft && sameFontSize && consistentGap) {
        curPara.lines.push(line);
        curPara.maxWidth = Math.max(curPara.maxWidth, line.width);
      } else {
        paras.push(curPara);
        curPara = {
          id: `para_${pageNum}_${paras.length}`,
          left: line.left,
          maxWidth: line.width,
          pdfFontSize: line.pdfFontSize,
          lines: [line]
        };
      }
    });
    if (curPara) paras.push(curPara);

    // Calculate baseline-to-baseline pitch in PDF points for each paragraph
    paras.forEach((para) => {
      let totalPitchPt = 0;
      let pitchCount = 0;
      for (let i = 0; i < para.lines.length - 1; i++) {
        const lineA = para.lines[i];
        const lineB = para.lines[i + 1];
        const pPt = Math.abs(lineA.pdfY - lineB.pdfY);
        if (pPt > 0) {
          totalPitchPt += pPt;
          pitchCount++;
        }
      }
      para.linePitchPt =
        pitchCount > 0 ? totalPitchPt / pitchCount : para.lines[0].pdfFontSize * 1.35;
    });

    return paras;
  }

  /**
   * In-place contenteditable editing with exact font, caret placement, and paragraph reflow.
   */
  startInPlaceEdit(
    block,
    line,
    originalText,
    sampledBg,
    sampledText,
    pageNum,
    viewport,
    maskManager,
    clientX,
    clientY
  ) {
    if (block.classList.contains('editing')) return;
    this.lastActiveBlock = block;
    block.classList.add('editing');
    block.innerHTML = '';

    // Adobe Acrobat 4-corner bounding box handles
    ['tl', 'tr', 'bl', 'br'].forEach((corner) => {
      const h = document.createElement('div');
      h.className = `adobe-handle ${corner}`;
      block.appendChild(h);
    });

    const currentVal = block.dataset.currentText || originalText;
    const activeFamily = block.dataset.primaryFamily || line.fontMeta.primaryFamily;
    const activeStack = block.dataset.fontFamily || line.fontMeta.fontFamily;
    const activeSizePx = parseFloat(block.dataset.fontSizePx) || line.fontSizePx;
    const activeWeight = block.dataset.fontWeight || line.fontMeta.fontWeight;
    const activeStyle = block.dataset.fontStyle || line.fontMeta.fontStyle;
    const activeColor = block.dataset.sampledText || sampledText;
    const activeBg = block.dataset.sampledBg || sampledBg;

    // In-place contenteditable element matching baseline & metrics
    const editor = document.createElement('div');
    editor.className = 'inline-text-editor';
    editor.contentEditable = 'true';
    editor.spellcheck = this.spellcheckEnabled;
    editor.textContent = currentVal;

    editor.style.fontFamily = `"${activeFamily}", ${activeStack}`;
    editor.style.fontSize = `${activeSizePx}px`;
    editor.style.fontWeight = activeWeight;
    editor.style.fontStyle = activeStyle;
    editor.style.letterSpacing = line.letterSpacingPx ? `${line.letterSpacingPx}px` : 'normal';
    editor.style.color = activeColor;
    editor.style.backgroundColor = activeBg;
    if (block.dataset.textDecoration) editor.style.textDecoration = block.dataset.textDecoration;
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
    editor.style.textRendering = 'geometricPrecision';
    editor.style.webkitFontSmoothing = 'antialiased';

    block.appendChild(editor);
    editor.focus();

    // Place caret at click point or collapse to end without selecting all
    const sel = window.getSelection();
    if (sel) {
      if (clientX !== undefined && clientY !== undefined && document.caretRangeFromPoint) {
        const range = document.caretRangeFromPoint(clientX, clientY);
        if (range && editor.contains(range.startContainer)) {
          sel.removeAllRanges();
          sel.addRange(range);
        } else {
          const rangeEnd = document.createRange();
          rangeEnd.selectNodeContents(editor);
          rangeEnd.collapse(false);
          sel.removeAllRanges();
          sel.addRange(rangeEnd);
        }
      } else {
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }

    let isCommitted = false;
    const commit = () => {
      if (isCommitted) return;
      isCommitted = true;

      const val = editor.innerText.replace(/\r?\n$/, '');
      block.classList.remove('editing');
      block.dataset.currentText = val;
      block.innerHTML = '';

      this.commitTextChange(
        block,
        val,
        originalText,
        line,
        sampledBg,
        sampledText,
        pageNum,
        maskManager
      );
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

  /**
   * Commit a text change (programmatically or on blur), applying paragraph reflow and store recording.
   */
  commitTextChange(
    block,
    newText,
    originalText = null,
    _lineData = null,
    sampledBg = null,
    sampledText = null,
    pageNum = null,
    maskManager = null
  ) {
    const pNum = pageNum || parseInt(block.dataset.pageNum, 10);
    const origText = originalText || block.dataset.originalText || block.dataset.currentText;
    const bg = sampledBg || block.dataset.sampledBg || '#ffffff';
    const color = sampledText || block.dataset.sampledText || '#000000';
    const primaryFamily = block.dataset.primaryFamily || 'Arimo';
    const fontFamily = block.dataset.fontFamily || 'sans-serif';
    const fontWeight = block.dataset.fontWeight || '400';
    const fontStyle = block.dataset.fontStyle || 'normal';
    const fontSizePx = parseFloat(block.dataset.fontSizePx) || 16;
    const letterSpacingPx = parseFloat(block.dataset.letterSpacingPx) || 0;
    const pdfFontSize = parseFloat(block.dataset.pdfFontSize) || 12;
    const pdfX = parseFloat(block.dataset.pdfX) || 0;
    const pdfY = parseFloat(block.dataset.pdfY) || 0;
    const ttfFile = block.dataset.ttfFile || 'assets/fonts/Arimo-Variable.ttf';
    const lineId = block.id || block.dataset.lineId;

    block.dataset.currentText = newText;

    if (!maskManager) {
      const overlay = block.closest('.page-edit-overlay');
      maskManager = new MaskManager(overlay, this.store);
    }

    if (newText !== origText || block.dataset.formatDirty === 'true') {
      // Re-measure width with new text
      const newWidth = MetricMatcher.measureWidth(
        newText,
        primaryFamily,
        fontSizePx,
        fontWeight,
        fontStyle
      );
      const origWidth = parseFloat(block.style.width) || newWidth;
      const widthDelta = newWidth - origWidth;

      // Check for paragraph reflow if lengthened significantly
      const pageParas = this.paragraphs.get(pNum) || [];
      const para = pageParas.find((p) =>
        p.lines.some((l) => `line_${pNum}_${Math.round(l.pdfX)}_${Math.round(l.pdfY)}` === lineId)
      );

      if (para && widthDelta > 40) {
        this.reflowParagraph(para, lineId, newText, pNum);
      }

      const editData = {
        lineId,
        pageNum: pNum,
        left: parseFloat(block.style.left) || 0,
        top: parseFloat(block.style.top) || 0,
        width: Math.max(origWidth + Math.max(0, widthDelta), 24),
        height: parseFloat(block.style.height) || fontSizePx * 1.25,
        pdfX,
        pdfY,
        pdfWidth: origWidth,
        pdfHeight: fontSizePx * 1.25,
        pdfFontSize,
        maskBg: bg,
        bg,
        color,
        fontSizePx,
        letterSpacingPx,
        primaryFamily,
        fontFamily,
        fontWeight,
        fontStyle,
        isBold: fontWeight === '700' || fontWeight === 'bold',
        isItalic: fontStyle === 'italic',
        rotationDeg: parseFloat(block.dataset.rotationDeg) || 0,
        rotationRad: (((parseFloat(block.dataset.rotationDeg) || 0) * Math.PI) / 180),
        ttfFile,
        text: newText,
        originalText: origText
      };

      // Render visual mask
      maskManager.renderMask(editData);

      // Record edit into active document model for export
      const activeDoc = this.store
        .getState()
        .documents.find((d) => d.id === this.store.getState().activeDocId);
      if (activeDoc) {
        if (!activeDoc.edits) activeDoc.edits = {};
        if (!activeDoc.edits[pNum]) activeDoc.edits[pNum] = [];
        // Replace previous edit on same line if any
        activeDoc.edits[pNum] = activeDoc.edits[pNum].filter((e) => e.lineId !== lineId);
        activeDoc.edits[pNum].push(editData);
      }

      // Record undoable action into store
      this.store.pushAction({
        description: `Edit text on page ${pNum}`,
        undo: () => {
          block.dataset.currentText = origText;
          maskManager.removeMask(lineId);
          if (activeDoc && activeDoc.edits && activeDoc.edits[pNum]) {
            activeDoc.edits[pNum] = activeDoc.edits[pNum].filter((e) => e.lineId !== lineId);
          }
          this.eventBus.emit('doc:modified');
        },
        redo: () => {
          block.dataset.currentText = newText;
          maskManager.renderMask(editData);
          if (activeDoc) {
            if (!activeDoc.edits) activeDoc.edits = {};
            if (!activeDoc.edits[pNum]) activeDoc.edits[pNum] = [];
            activeDoc.edits[pNum].push(editData);
          }
          this.eventBus.emit('doc:modified');
        }
      });

      this.eventBus.emit('edit:committed', editData);
      this.eventBus.emit('doc:modified');
    }
  }

  /**
   * Reflow paragraph lines when text overflows original column width.
   */
  reflowParagraph(para, editedLineId, newText, pageNum) {
    const lineIndex = para.lines.findIndex(
      (l) => `line_${pageNum}_${Math.round(l.pdfX)}_${Math.round(l.pdfY)}` === editedLineId
    );
    if (lineIndex === -1) return;

    // Check if total lines in paragraph exceed column boundary
    const columnWidth = para.maxWidth;
    const words = newText.split(/\s+/);
    const primaryFamily = para.lines[lineIndex].fontMeta.primaryFamily;
    const fontSize = para.lines[lineIndex].fontSizePx;

    const wrappedLines = [];
    let curLine = '';
    words.forEach((w) => {
      const testLine = curLine ? `${curLine} ${w}` : w;
      const testWidth = MetricMatcher.measureWidth(testLine, primaryFamily, fontSize);
      if (testWidth > columnWidth && curLine) {
        wrappedLines.push(curLine);
        curLine = w;
      } else {
        curLine = testLine;
      }
    });
    if (curLine) wrappedLines.push(curLine);

    if (wrappedLines.length > 1) {
      // Lines wrapped: shift subsequent lines down using preserved baseline pitch
      const addedLines = wrappedLines.length - 1;
      const lineData = para.lines[lineIndex];
      const viewportScale = lineData.fontSizePx / lineData.pdfFontSize;
      const pitchPx = para.linePitchPt * viewportScale;
      const shiftPx = addedLines * pitchPx;

      for (let i = lineIndex + 1; i < para.lines.length; i++) {
        const subsequentLine = para.lines[i];
        subsequentLine.pdfY -= addedLines * para.linePitchPt;
        const subId = `line_${pageNum}_${Math.round(subsequentLine.pdfX)}_${Math.round(subsequentLine.pdfY + addedLines * para.linePitchPt)}`;
        const subBlock =
          document.getElementById(subId) ||
          document.getElementById(
            `line_${pageNum}_${Math.round(subsequentLine.pdfX)}_${Math.round(subsequentLine.pdfY)}`
          );
        if (subBlock) {
          const currentTop = parseFloat(subBlock.style.top) || subsequentLine.top;
          subBlock.style.top = `${currentTop + shiftPx}px`;
          subBlock.dataset.pdfY = String(subsequentLine.pdfY);
        }
      }

      // Check overflow boundary against page height
      const pageWrap = document.getElementById(`pdf-page-${pageNum}`);
      if (pageWrap) {
        const pageHeight = parseFloat(pageWrap.style.minHeight) || 842;
        const lastLine = para.lines[para.lines.length - 1];
        if (lastLine.top + shiftPx > pageHeight - 40) {
          const badge = document.createElement('div');
          badge.className = 'text-overflow-badge';
          badge.textContent = 'Text overflow detected';
          pageWrap.appendChild(badge);
        }
      }
    }
  }

  /**
   * Apply Home ribbon formatting to the active/last-edited PDF line block.
   */
  applyFormatting(action, value = null) {
    const block =
      document.querySelector('.text-edit-block.editing') ||
      (this.lastActiveBlock && this.lastActiveBlock.isConnected ? this.lastActiveBlock : null);
    if (!block) return false;

    const editor = block.querySelector('.inline-text-editor');
    let dirty = false;

    switch (action) {
      case 'bold': {
        const nextBold = !(block.dataset.fontWeight === '700' || block.dataset.fontWeight === 'bold');
        block.dataset.fontWeight = nextBold ? '700' : '400';
        if (editor) editor.style.fontWeight = block.dataset.fontWeight;
        dirty = true;
        break;
      }
      case 'italic': {
        const nextItalic = block.dataset.fontStyle !== 'italic';
        block.dataset.fontStyle = nextItalic ? 'italic' : 'normal';
        if (editor) editor.style.fontStyle = block.dataset.fontStyle;
        dirty = true;
        break;
      }
      case 'underline': {
        const hasU = (block.dataset.textDecoration || '').includes('underline');
        block.dataset.textDecoration = hasU ? 'none' : 'underline';
        if (editor) editor.style.textDecoration = block.dataset.textDecoration;
        dirty = true;
        break;
      }
      case 'strike': {
        const hasS = (block.dataset.textDecoration || '').includes('line-through');
        block.dataset.textDecoration = hasS ? 'none' : 'line-through';
        if (editor) editor.style.textDecoration = block.dataset.textDecoration;
        dirty = true;
        break;
      }
      case 'font-family': {
        if (value) {
          const primary = String(value).split(',')[0].replace(/['"]/g, '').trim();
          block.dataset.primaryFamily = primary;
          block.dataset.fontFamily = String(value);
          if (editor) editor.style.fontFamily = `"${primary}", ${value}`;
          dirty = true;
        }
        break;
      }
      case 'font-size': {
        const pt = parseFloat(value);
        if (pt > 0) {
          const curPt = parseFloat(block.dataset.pdfFontSize) || 12;
          const curPx = parseFloat(block.dataset.fontSizePx) || 15;
          const scale = curPx / curPt;
          block.dataset.pdfFontSize = String(pt);
          block.dataset.fontSizePx = String(pt * scale);
          if (editor) editor.style.fontSize = `${pt * scale}px`;
          dirty = true;
        }
        break;
      }
      case 'font-grow':
      case 'font-shrink': {
        const delta = action === 'font-grow' ? 2 : -2;
        const curPt = parseFloat(block.dataset.pdfFontSize) || 12;
        const curPx = parseFloat(block.dataset.fontSizePx) || 15;
        const scale = curPx / curPt;
        const nextPt = Math.max(6, Math.min(72, curPt + delta));
        block.dataset.pdfFontSize = String(nextPt);
        block.dataset.fontSizePx = String(nextPt * scale);
        if (editor) editor.style.fontSize = `${nextPt * scale}px`;
        dirty = true;
        break;
      }
      case 'text-color': {
        if (value) {
          block.dataset.sampledText = value;
          if (editor) editor.style.color = value;
          dirty = true;
        }
        break;
      }
      case 'highlight-color': {
        if (value) {
          block.dataset.sampledBg = value;
          if (editor) editor.style.backgroundColor = value;
          dirty = true;
        }
        break;
      }
      case 'clear': {
        block.dataset.fontWeight = '400';
        block.dataset.fontStyle = 'normal';
        block.dataset.textDecoration = 'none';
        if (editor) {
          editor.style.fontWeight = '400';
          editor.style.fontStyle = 'normal';
          editor.style.textDecoration = 'none';
        }
        dirty = true;
        break;
      }
      case 'align-left':
      case 'align-center':
      case 'align-right':
      case 'align-justify': {
        const align = action.replace('align-', '');
        block.style.textAlign = align;
        if (editor) editor.style.textAlign = align;
        dirty = true;
        break;
      }
      default:
        return false;
    }

    if (dirty) {
      block.dataset.formatDirty = 'true';
      if (!editor) {
        const text = block.dataset.currentText || block.dataset.originalText || '';
        this.commitTextChange(block, text);
      }
    }
    return true;
  }

  setSpellcheck(enabled) {
    this.spellcheckEnabled = Boolean(enabled);
    document.querySelectorAll('.inline-text-editor').forEach((el) => {
      el.spellcheck = this.spellcheckEnabled;
    });
  }
}
