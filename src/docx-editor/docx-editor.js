/**
 * Docly DOCX / Rich Text Document Engine
 * Complete Word-processing features for rich text documents:
 * - Font formatting: family, size (grow/shrink), bold, italic, underline, strikethrough, sub/superscript
 * - Alignment, line spacing (1.0, 1.15, 1.5, 2.0), indent/outdent, lists, clear formatting
 * - Inserts: Table (3x3), Image, SVG Shapes, Hyperlinks, Page Breaks, Header/Footer
 * - Review tools: Word Count statistics dialog, spellcheck toggle
 */

import { showInputModal } from '../ui/input-modal.js';

export class DocxEditor {
  constructor(store, eventBus, toasts) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.currentFontSizePt = 11;
  }

  getEditorElement() {
    return (
      document.getElementById('active-document-body') ||
      document.getElementById('docx-page-body') ||
      document.querySelector('.sheet-content-editable')
    );
  }

  focus() {
    const el = this.getEditorElement();
    if (el) el.focus();
  }

  exec(command, value = null) {
    this.focus();
    document.execCommand(command, false, value);
    this.notifyChange();
  }

  notifyChange() {
    const el = this.getEditorElement();
    if (el && this.store) {
      const activeDoc = this.store.getState().documents.find(
        (d) => d.id === this.store.getState().activeDocId
      );
      if (activeDoc) {
        activeDoc.content = el.innerHTML;
        activeDoc.isModified = true;
        this.eventBus.emit('doc:modified', activeDoc);
      }
    }
  }

  // ── Font Formatting ─────────────────────────────────────────────────────
  setFontFamily(family) {
    this.exec('fontName', family);
  }

  setFontSize(pt) {
    this.currentFontSizePt = parseInt(pt, 10) || 11;
    this.focus();
    // Wrap selection in span with inline font-size in pt
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
      const range = selection.getRangeAt(0);
      const span = document.createElement('span');
      span.style.fontSize = `${this.currentFontSizePt}pt`;
      try {
        range.surroundContents(span);
      } catch {
        this.exec('fontSize', '3');
      }
    }
    this.notifyChange();
  }

  growFontSize() {
    this.currentFontSizePt = Math.min(72, (this.currentFontSizePt || 11) + 2);
    this.setFontSize(this.currentFontSizePt);
    if (this.toasts) this.toasts.show(`Font size: ${this.currentFontSizePt}pt`, 'info');
  }

  shrinkFontSize() {
    this.currentFontSizePt = Math.max(6, (this.currentFontSizePt || 11) - 2);
    this.setFontSize(this.currentFontSizePt);
    if (this.toasts) this.toasts.show(`Font size: ${this.currentFontSizePt}pt`, 'info');
  }

  toggleBold() {
    this.exec('bold');
  }

  toggleItalic() {
    this.exec('italic');
  }

  toggleUnderline() {
    this.exec('underline');
  }

  toggleStrikethrough() {
    this.exec('strikeThrough');
  }

  toggleSubscript() {
    this.exec('subscript');
  }

  toggleSuperscript() {
    this.exec('superscript');
  }

  setTextColor(color) {
    this.exec('foreColor', color);
  }

  setHighlightColor(color) {
    this.exec('hiliteColor', color);
  }

  clearFormatting() {
    this.exec('removeFormat');
  }

  // ── Paragraph Formatting ────────────────────────────────────────────────
  alignLeft() {
    this.exec('justifyLeft');
  }

  alignCenter() {
    this.exec('justifyCenter');
  }

  alignRight() {
    this.exec('justifyRight');
  }

  alignJustify() {
    this.exec('justifyFull');
  }

  toggleBullets() {
    this.exec('insertUnorderedList');
  }

  toggleNumbering() {
    this.exec('insertOrderedList');
  }

  indent() {
    this.exec('indent');
  }

  outdent() {
    this.exec('outdent');
  }

  setLineSpacing(factor = 1.15) {
    this.focus();
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      let node = selection.anchorNode;
      while (node && node !== this.getEditorElement() && node.nodeType !== Node.ELEMENT_NODE) {
        node = node.parentNode;
      }
      if (node && node.nodeType === Node.ELEMENT_NODE) {
        node.style.lineHeight = String(factor);
        this.notifyChange();
        if (this.toasts) this.toasts.show(`Line spacing set to ${factor}`, 'info');
      }
    }
  }

  // ── Inserts ─────────────────────────────────────────────────────────────
  insertTable(rows = 3, cols = 3) {
    this.focus();
    const table = document.createElement('table');
    table.className = 'docly-inserted-table';
    table.style.cssText =
      'width: 100%; border-collapse: collapse; margin: 16px 0; border: 1px solid #ccc; font-size: 13px;';

    const tbody = document.createElement('tbody');
    for (let r = 0; r < rows; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c++) {
        const td = document.createElement('td');
        td.style.cssText =
          'border: 1px solid #ccc; padding: 8px 12px; min-width: 60px; outline: none;';
        td.contentEditable = 'true';
        td.textContent = r === 0 ? `Header ${c + 1}` : `Data ${r},${c + 1}`;
        if (r === 0) {
          td.style.backgroundColor = '#f3f4f6';
          td.style.fontWeight = 'bold';
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    this.insertNodeAtCursor(table);
    if (this.toasts) this.toasts.show(`Inserted ${rows}x${cols} table`, 'success');
  }

  insertImage(src = null) {
    this.focus();
    if (!src) {
      // Create hidden file input for local images
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/*';
      input.onchange = (e) => {
        const file = e.target.files[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = (loadEvt) => {
            this.insertImage(loadEvt.target.result);
          };
          reader.readAsDataURL(file);
        }
      };
      input.click();
      return;
    }

    const img = document.createElement('img');
    img.src = src;
    img.style.cssText =
      'max-width: 100%; height: auto; border-radius: 4px; margin: 12px 0; display: inline-block;';
    this.insertNodeAtCursor(img);
    if (this.toasts) this.toasts.show('Image inserted', 'success');
  }

  insertShape(type = 'rectangle') {
    this.focus();
    let shapeSvg = '';
    if (type === 'rectangle') {
      shapeSvg = `<svg width="200" height="100" viewBox="0 0 200 100"><rect x="5" y="5" width="190" height="90" fill="#3b82f6" fill-opacity="0.2" stroke="#2563eb" stroke-width="2" rx="4"/></svg>`;
    } else if (type === 'circle' || type === 'ellipse') {
      shapeSvg = `<svg width="120" height="120" viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" fill="#10b981" fill-opacity="0.2" stroke="#059669" stroke-width="2"/></svg>`;
    } else if (type === 'arrow') {
      shapeSvg = `<svg width="160" height="40" viewBox="0 0 160 40"><line x1="10" y1="20" x2="140" y2="20" stroke="#f59e0b" stroke-width="3"/><polygon points="140,12 155,20 140,28" fill="#f59e0b"/></svg>`;
    }

    const span = document.createElement('span');
    span.className = 'docly-inserted-shape';
    span.style.display = 'inline-block';
    span.style.margin = '8px';
    span.innerHTML = shapeSvg;
    this.insertNodeAtCursor(span);
    if (this.toasts) this.toasts.show(`Inserted ${type} shape`, 'success');
  }

  async insertLink() {
    this.focus();
    const url = await showInputModal({
      title: 'Insert Hyperlink',
      label: 'Enter URL:',
      placeholder: 'https://example.com',
      defaultValue: 'https://',
      confirmText: 'Insert Link'
    });
    if (url && url.trim() && url.trim() !== 'https://') {
      this.exec('createLink', url.trim());
      if (this.toasts) this.toasts.show('Hyperlink inserted', 'success');
    }
  }

  insertPageBreak() {
    this.focus();
    const pageBreak = document.createElement('div');
    pageBreak.className = 'docly-page-break';
    pageBreak.style.cssText =
      'page-break-after: always; border-bottom: 2px dashed #9ca3af; margin: 30px 0; text-align: center; color: #9ca3af; font-size: 11px; user-select: none; padding: 4px 0;';
    pageBreak.setAttribute('contenteditable', 'false');
    pageBreak.textContent = '— Page Break —';
    this.insertNodeAtCursor(pageBreak);
    if (this.toasts) this.toasts.show('Page break inserted', 'info');
  }

  toggleHeaderFooter() {
    const el = this.getEditorElement();
    if (!el) return;
    const sheet = el.closest('.a4-page-sheet') || document.querySelector('.a4-page-sheet');
    if (!sheet) return;

    let header = sheet.querySelector('.sheet-header-area');
    if (!header) {
      header = document.createElement('div');
      header.className = 'sheet-header-area';
      header.style.cssText =
        'display: flex; justify-content: space-between; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; margin-bottom: 16px; font-size: 11px; color: #6b7280;';
      header.innerHTML = `
        <span class="sheet-meta-left" contenteditable="true">Header Title</span>
        <span class="sheet-meta-right" contenteditable="true">Page 1</span>
      `;
      sheet.prepend(header);
      if (this.toasts) this.toasts.show('Header enabled', 'success');
    } else {
      header.style.display = header.style.display === 'none' ? 'flex' : 'none';
      if (this.toasts)
        this.toasts.show(
          `Header ${header.style.display === 'none' ? 'hidden' : 'visible'}`,
          'info'
        );
    }
  }

  insertNodeAtCursor(node) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(node);
      range.setStartAfter(node);
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
    } else {
      const el = this.getEditorElement();
      if (el) el.appendChild(node);
    }
    this.notifyChange();
  }

  // ── Word Count Modal ────────────────────────────────────────────────────
  showWordCountDialog(customText = null, pageCount = null) {
    const el = this.getEditorElement();
    const text = customText !== null ? String(customText) : (el ? el.innerText || el.textContent || '' : '');

    const words = (text.match(/\b\S+\b/g) || []).length;
    const charsWithSpaces = text.length;
    const charsWithoutSpaces = text.replace(/\s/g, '').length;
    const paragraphs = text.split(/\r?\n\s*\r?\n/).filter((p) => p.trim().length > 0).length || (text.trim() ? 1 : 0);
    const readingTimeMin = Math.ceil(words / 200) || 1;

    let modal = document.getElementById('docx-word-count-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'docx-word-count-modal';
      modal.className = 'docly-modal-backdrop';
      modal.style.cssText =
        'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; z-index: 9999;';
      document.body.appendChild(modal);
    }

    modal.innerHTML = `
      <div class="docly-modal" style="background: #fff; border-radius: 8px; width: 400px; padding: 20px; box-shadow: 0 8px 30px rgba(0,0,0,0.3); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 1px solid #eee; padding-bottom: 8px;">
          <h3 style="margin: 0; font-size: 16px; font-weight: 600; color: #1f2937;">Word Count Statistics</h3>
          <button id="btn-wc-modal-close" style="background: none; border: none; font-size: 18px; cursor: pointer; color: #666;">&times;</button>
        </div>
        
        <div style="display: flex; flex-direction: column; gap: 10px; font-size: 13px; color: #374151; margin-bottom: 20px;">
          <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #e5e7eb; padding-bottom: 4px;">
            <span>Words:</span>
            <strong id="wc-words">${words}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #e5e7eb; padding-bottom: 4px;">
            <span>Characters (with spaces):</span>
            <strong id="wc-chars-spaces">${charsWithSpaces}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #e5e7eb; padding-bottom: 4px;">
            <span>Characters (no spaces):</span>
            <strong id="wc-chars-nospaces">${charsWithoutSpaces}</strong>
          </div>
          <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #e5e7eb; padding-bottom: 4px;">
            <span>Paragraphs:</span>
            <strong id="wc-paragraphs">${paragraphs}</strong>
          </div>
          ${pageCount ? `<div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #e5e7eb; padding-bottom: 4px;">
            <span>Pages:</span>
            <strong id="wc-pages">${pageCount}</strong>
          </div>` : ''}
          <div style="display: flex; justify-content: space-between; border-bottom: 1px dashed #e5e7eb; padding-bottom: 4px;">
            <span>Estimated Reading Time:</span>
            <strong id="wc-reading-time">~${readingTimeMin} min</strong>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end;">
          <button id="btn-wc-modal-ok" style="padding: 6px 18px; background: #2563eb; color: #fff; border: none; border-radius: 4px; font-size: 13px; font-weight: 500; cursor: pointer;">Close</button>
        </div>
      </div>
    `;

    const closeModal = () => modal.remove();
    modal.querySelector('#btn-wc-modal-close').onclick = closeModal;
    modal.querySelector('#btn-wc-modal-ok').onclick = closeModal;
  }

  // ── Spell Check Toggle ──────────────────────────────────────────────────
  toggleSpellCheck() {
    const el = this.getEditorElement();
    if (el) {
      const current = el.getAttribute('spellcheck') === 'true';
      el.setAttribute('spellcheck', String(!current));
      if (this.toasts)
        this.toasts.show(`Spell check ${!current ? 'enabled' : 'disabled'}`, 'info');
    }
  }
}
