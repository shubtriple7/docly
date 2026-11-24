/**
 * Docly Student Revision Panel & Multi-Format Exporter
 * Groups highlights and notes by tag, then by page.
 * Click to jump and flash target location. Real-time tag and search filtering.
 * Exports to PDF (revision sheet), Markdown (.md), and Anki Flashcard Deck (CSV).
 */

import { showInputModal } from '../ui/input-modal.js';

export class RevisionPanel {
  constructor(studyManager, store, eventBus, toasts = null) {
    this.study = studyManager;
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;

    this.activeFilterTag = 'all';
    this.searchQuery = '';
    this.container = null;
    this.isOpen = false;

    this.bindEvents();
  }

  bindEvents() {
    if (this.eventBus) {
      this.eventBus.on('highlight:added', () => this.refreshContent());
      this.eventBus.on('highlight:removed', () => this.refreshContent());
      this.eventBus.on('highlight:updated', () => this.refreshContent());
      this.eventBus.on('study:tags-updated', () => this.refreshContent());
      this.eventBus.on('document:changed', () => this.refreshContent());
    }
  }

  toggle(forceOpen = null) {
    if (!this.container) {
      this.initUI();
    }
    const shouldOpen = forceOpen !== null ? forceOpen : !this.isOpen;
    this.isOpen = shouldOpen;

    if (this.isOpen) {
      this.container.classList.remove('hidden');
      this.container.style.display = 'flex';
      this.refreshContent();
    } else {
      this.container.classList.add('hidden');
      this.container.style.display = 'none';
    }
  }

  initUI() {
    let panel = document.getElementById('docly-revision-panel');
    if (!panel) {
      panel = document.createElement('aside');
      panel.id = 'docly-revision-panel';
      panel.className = 'docly-revision-panel hidden';
      panel.style.position = 'fixed';
      panel.style.top = '72px';
      panel.style.right = '0';
      panel.style.bottom = '26px';
      panel.style.width = '360px';
      panel.style.zIndex = '50';
      panel.style.background = '#ffffff';
      panel.style.borderLeft = '1px solid #cbd5e1';
      panel.style.boxShadow = '-4px 0 16px rgba(0, 0, 0, 0.08)';
      panel.style.flexDirection = 'column';
      panel.style.display = 'none';
      panel.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

      panel.innerHTML = `
        <!-- Panel Header -->
        <div class="rev-header" style="display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #e2e8f0; background: #f8fafc;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0078d4" stroke-width="2"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
            <span style="font-weight: 600; font-size: 14px; color: #1e293b;">Revision &amp; Study Notes</span>
          </div>
          <button id="btn-close-revision-panel" style="border: none; background: transparent; font-size: 18px; color: #64748b; cursor: pointer;">&times;</button>
        </div>

        <!-- Toolbar: Filters, Search, and Export Buttons -->
        <div class="rev-toolbar" style="padding: 10px 14px; border-bottom: 1px solid #f1f5f9; display: flex; flex-direction: column; gap: 8px; background: #ffffff;">
          <input type="text" id="rev-search-input" placeholder="Search highlights and notes..." style="width: 100%; box-sizing: border-box; padding: 6px 10px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px;">
          
          <!-- Tag filter pills -->
          <div id="rev-tag-pills" style="display: flex; gap: 4px; overflow-x: auto; padding-bottom: 2px;">
            <!-- Filter pills injected dynamically -->
          </div>

          <!-- Export Actions Bar -->
          <div style="display: flex; gap: 6px; align-items: center; justify-content: space-between; padding-top: 4px; border-top: 1px solid #f1f5f9;">
            <span style="font-size: 11px; font-weight: 600; color: #64748b;">Export:</span>
            <div style="display: flex; gap: 4px;">
              <button id="btn-rev-export-pdf" style="font-size: 11px; padding: 3px 8px; background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; border-radius: 3px; cursor: pointer; font-weight: 500;">PDF</button>
              <button id="btn-rev-export-md" style="font-size: 11px; padding: 3px 8px; background: #f0fdf4; color: #15803d; border: 1px solid #bbf7d0; border-radius: 3px; cursor: pointer; font-weight: 500;">Markdown</button>
              <button id="btn-rev-export-anki" style="font-size: 11px; padding: 3px 8px; background: #faf5ff; color: #7e22ce; border: 1px solid #e9d5ff; border-radius: 3px; cursor: pointer; font-weight: 500;">Anki CSV</button>
            </div>
          </div>
        </div>

        <!-- Highlight List Container -->
        <div id="rev-cards-list" style="flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; background: #f8fafc;">
          <!-- Highlight cards injected dynamically -->
        </div>

        <!-- Stats Footer -->
        <div id="rev-footer-stats" style="padding: 8px 14px; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; background: #ffffff; display: flex; justify-content: space-between;">
          <span id="rev-total-count">0 Highlights</span>
          <button id="btn-rev-tag-settings" style="border: none; background: transparent; color: #0078d4; cursor: pointer; font-size: 11px; padding: 0;">Customize Tags</button>
        </div>
      `;

      document.body.appendChild(panel);
    }

    this.container = panel;

    // Bind event handlers
    panel.querySelector('#btn-close-revision-panel').addEventListener('click', () => this.toggle(false));
    panel.querySelector('#rev-search-input').addEventListener('input', (e) => {
      this.searchQuery = e.target.value.toLowerCase().trim();
      this.renderCardsList();
    });

    panel.querySelector('#btn-rev-export-pdf').addEventListener('click', () => this.exportRevisionSheetPdf());
    panel.querySelector('#btn-rev-export-md').addEventListener('click', () => this.exportRevisionMarkdown());
    panel.querySelector('#btn-rev-export-anki').addEventListener('click', () => this.exportAnkiDeck());
    panel.querySelector('#btn-rev-tag-settings').addEventListener('click', () => this.showTagSettingsModal());
  }

  refreshContent() {
    if (!this.container) return;
    this.renderFilterPills();
    this.renderCardsList();
  }

  renderFilterPills() {
    const pillsWrap = this.container.querySelector('#rev-tag-pills');
    if (!pillsWrap) return;

    const tags = this.study.getTags();
    const allBtn = `
      <button class="rev-tag-pill ${this.activeFilterTag === 'all' ? 'active' : ''}" data-filter-tag="all" style="font-size: 11px; padding: 2px 8px; border-radius: 12px; border: 1px solid #cbd5e1; background: ${this.activeFilterTag === 'all' ? '#1e293b' : '#ffffff'}; color: ${this.activeFilterTag === 'all' ? '#ffffff' : '#334155'}; cursor: pointer; white-space: nowrap;">
        All
      </button>
    `;

    const tagButtons = Object.values(tags).map((t) => {
      const isActive = this.activeFilterTag === t.id;
      return `
        <button class="rev-tag-pill ${isActive ? 'active' : ''}" data-filter-tag="${t.id}" style="font-size: 11px; padding: 2px 8px; border-radius: 12px; border: 1px solid ${t.color}; background: ${isActive ? t.color : '#ffffff'}; color: ${isActive ? '#ffffff' : '#1e293b'}; cursor: pointer; white-space: nowrap;">
          ${t.label}
        </button>
      `;
    }).join('');

    pillsWrap.innerHTML = allBtn + tagButtons;

    pillsWrap.querySelectorAll('.rev-tag-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeFilterTag = btn.getAttribute('data-filter-tag');
        this.renderFilterPills();
        this.renderCardsList();
      });
    });
  }

  renderCardsList() {
    const listWrap = this.container.querySelector('#rev-cards-list');
    const totalCountEl = this.container.querySelector('#rev-total-count');
    if (!listWrap) return;

    const allHighlights = this.study.getAllHighlights();
    const filtered = allHighlights.filter((hl) => {
      const matchTag = this.activeFilterTag === 'all' || hl.tag === this.activeFilterTag;
      const matchSearch = !this.searchQuery ||
        (hl.text && hl.text.toLowerCase().includes(this.searchQuery)) ||
        (hl.note && hl.note.toLowerCase().includes(this.searchQuery));
      return matchTag && matchSearch;
    });

    if (totalCountEl) {
      totalCountEl.textContent = `${filtered.length} Highlights${this.activeFilterTag !== 'all' ? ` (${this.study.getTag(this.activeFilterTag).label})` : ''}`;
    }

    if (filtered.length === 0) {
      listWrap.innerHTML = `
        <div style="text-align: center; padding: 32px 16px; color: #94a3b8; font-size: 13px;">
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" style="margin-bottom: 8px;"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <p style="margin: 0;">No highlights match your criteria.</p>
          <p style="font-size: 11px; margin-top: 4px;">Select text in the PDF and click Highlight to create one.</p>
        </div>
      `;
      return;
    }

    // Group by Tag, then sorted by Page Number
    const grouped = {};
    filtered.forEach((hl) => {
      if (!grouped[hl.tag]) grouped[hl.tag] = [];
      grouped[hl.tag].push(hl);
    });

    let html = '';
    for (const tagId of Object.keys(grouped)) {
      const tagInfo = this.study.getTag(tagId);
      const items = grouped[tagId].sort((a, b) => a.pageNum - b.pageNum);

      html += `
        <div class="rev-group" style="margin-bottom: 12px;">
          <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 6px;">
            <span style="width: 8px; height: 8px; border-radius: 50%; background: ${tagInfo.color};"></span>
            <span style="font-size: 12px; font-weight: 600; color: #334155;">${tagInfo.label}</span>
            <span style="font-size: 10px; background: #e2e8f0; color: #475569; padding: 1px 6px; border-radius: 10px;">${items.length}</span>
          </div>
          <div style="display: flex; flex-direction: column; gap: 8px;">
      `;

      items.forEach((item) => {
        html += `
          <div class="rev-card" data-hl-id="${item.id}" style="background: #ffffff; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.03); cursor: pointer; transition: all 0.15s;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
              <span style="font-size: 10px; font-weight: 600; background: #f1f5f9; color: #0078d4; padding: 2px 6px; border-radius: 4px;">Page ${item.pageNum}</span>
              <div style="display: flex; gap: 4px;">
                <button class="btn-card-edit" data-hl-id="${item.id}" title="Edit note" style="border: none; background: transparent; cursor: pointer; color: #64748b; font-size: 11px;">Edit</button>
                <button class="btn-card-del" data-hl-id="${item.id}" title="Delete" style="border: none; background: transparent; cursor: pointer; color: #ef4444; font-size: 11px;">&times;</button>
              </div>
            </div>
            ${item.text ? `<div style="font-size: 12px; color: #1e293b; font-style: italic; margin-bottom: 6px; line-height: 1.4; border-left: 3px solid ${tagInfo.color}; padding-left: 6px;">"${item.text}"</div>` : ''}
            <div style="font-size: 11px; color: #475569;">
              ${item.note ? `<strong>Note:</strong> ${item.note}` : '<em style="color: #94a3b8;">No note added. Click to edit.</em>'}
            </div>
          </div>
        `;
      });

      html += `
          </div>
        </div>
      `;
    }

    listWrap.innerHTML = html;

    // Attach card event listeners
    listWrap.querySelectorAll('.rev-card').forEach((card) => {
      const hlId = card.getAttribute('data-hl-id');
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-card-edit') || e.target.closest('.btn-card-del')) return;
        this.study.jumpToHighlight(hlId);
      });
    });

    listWrap.querySelectorAll('.btn-card-del').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const hlId = btn.getAttribute('data-hl-id');
        this.study.removeHighlight(hlId);
      });
    });

    listWrap.querySelectorAll('.btn-card-edit').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const hlId = btn.getAttribute('data-hl-id');
        const hl = this.study.getAllHighlights().find((h) => h.id === hlId);
        if (hl) {
          const newNote = await showInputModal({
            title: 'Edit Study Note',
            label: 'Note:',
            defaultValue: hl.note || '',
            confirmText: 'Save'
          });
          if (newNote !== null) {
            this.study.updateHighlight(hlId, { note: newNote });
          }
        }
      });
    });
  }

  showTagSettingsModal() {
    let modal = document.getElementById('docly-tag-settings-modal');
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = 'docly-tag-settings-modal';
    modal.className = 'docly-modal-overlay';
    modal.style.position = 'fixed';
    modal.style.top = '0';
    modal.style.left = '0';
    modal.style.width = '100vw';
    modal.style.height = '100vh';
    modal.style.zIndex = '10000';
    modal.style.background = 'rgba(0, 0, 0, 0.45)';
    modal.style.display = 'flex';
    modal.style.alignItems = 'center';
    modal.style.justifyContent = 'center';

    const tags = this.study.getTags();
    const rows = Object.values(tags).map((t) => `
      <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px;">
        <input type="color" class="tag-color-picker" data-tag-id="${t.id}" value="${t.color}" style="width: 32px; height: 28px; border: none; cursor: pointer; border-radius: 4px;">
        <input type="text" class="tag-label-input" data-tag-id="${t.id}" value="${t.label}" style="flex: 1; padding: 4px 8px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 4px;">
      </div>
    `).join('');

    modal.innerHTML = `
      <div style="background: #ffffff; border-radius: 8px; width: 340px; padding: 16px; box-shadow: 0 10px 25px rgba(0,0,0,0.2); font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
          <h3 style="margin: 0; font-size: 14px; font-weight: 600; color: #1e293b;">Customize Study Tags</h3>
          <button id="btn-close-tag-modal" style="border: none; background: transparent; font-size: 16px; cursor: pointer;">&times;</button>
        </div>
        <div style="margin-bottom: 16px;">
          ${rows}
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center;">
          <button id="btn-reset-tags" style="font-size: 11px; background: transparent; border: 1px solid #cbd5e1; padding: 4px 10px; border-radius: 4px; cursor: pointer;">Reset Defaults</button>
          <button id="btn-save-tags" style="font-size: 12px; background: #0078d4; color: #ffffff; border: none; padding: 4px 14px; border-radius: 4px; font-weight: 500; cursor: pointer;">Save</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#btn-close-tag-modal').addEventListener('click', () => modal.remove());
    modal.querySelector('#btn-reset-tags').addEventListener('click', () => {
      this.study.resetTagsToDefault();
      modal.remove();
      this.refreshContent();
    });
    modal.querySelector('#btn-save-tags').addEventListener('click', () => {
      modal.querySelectorAll('.tag-color-picker').forEach((picker) => {
        const id = picker.getAttribute('data-tag-id');
        this.study.setTagColor(id, picker.value);
      });
      modal.querySelectorAll('.tag-label-input').forEach((input) => {
        const id = input.getAttribute('data-tag-id');
        this.study.renameTag(id, input.value);
      });
      modal.remove();
      this.refreshContent();
    });
  }

  // ──────────────────────────────────────────────────────────────────
  // MULTI-FORMAT EXPORT ENGINE (PDF, Markdown, Anki CSV)
  // ──────────────────────────────────────────────────────────────────

  /**
   * 1. Export Revision Sheet as formatted PDF using pdf-lib
   */
  async exportRevisionSheetPdf(outputFileName = 'Docly_Student_Revision_Sheet.pdf') {
    const PDFLib = window.PDFLib || (typeof require !== 'undefined' ? require('pdf-lib') : null);
    if (!PDFLib) {
      if (this.toasts) this.toasts.show('pdf-lib not available for PDF export', 'error');
      return null;
    }

    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const doc = await PDFDocument.create();
    const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
    const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
    const fontOblique = await doc.embedFont(StandardFonts.HelveticaOblique);

    const highlights = this.study.getAllHighlights();
    const activeDoc = this.store && typeof this.store.getState === 'function' ?
      this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId) : null;
    const docTitle = activeDoc ? (activeDoc.title || 'Course Document') : 'Study Document';

    let page = doc.addPage([595.28, 841.89]); // A4 portrait
    const { width, height } = page.getSize();
    let y = height - 50;

    // Title & Header Banner
    page.drawText('Docly Student Revision Sheet', {
      x: 50,
      y,
      size: 20,
      font: fontBold,
      color: rgb(0, 0.47, 0.83)
    });
    y -= 22;

    page.drawText(`Document: ${docTitle} | Date: ${new Date().toLocaleDateString()}`, {
      x: 50,
      y,
      size: 11,
      font: fontRegular,
      color: rgb(0.3, 0.35, 0.4)
    });
    y -= 14;

    page.drawLine({
      start: { x: 50, y },
      end: { x: width - 50, y },
      thickness: 1.5,
      color: rgb(0.8, 0.85, 0.9)
    });
    y -= 25;

    // Breakdown stats
    page.drawText(`Total Highlights: ${highlights.length}`, {
      x: 50,
      y,
      size: 12,
      font: fontBold,
      color: rgb(0.1, 0.1, 0.1)
    });
    y -= 25;

    // Group items by Tag
    const grouped = {};
    highlights.forEach((hl) => {
      if (!grouped[hl.tag]) grouped[hl.tag] = [];
      grouped[hl.tag].push(hl);
    });

    for (const tagId of Object.keys(grouped)) {
      const tagInfo = this.study.getTag(tagId);
      const items = grouped[tagId];

      if (y < 80) {
        page = doc.addPage([595.28, 841.89]);
        y = height - 50;
      }

      // Tag section header
      page.drawText(`${tagInfo.label} (${items.length})`, {
        x: 50,
        y,
        size: 14,
        font: fontBold,
        color: rgb(0.12, 0.16, 0.22)
      });
      y -= 18;

      for (const item of items) {
        if (y < 70) {
          page = doc.addPage([595.28, 841.89]);
          y = height - 50;
        }

        // Page pill
        page.drawText(`[Page ${item.pageNum}]`, {
          x: 55,
          y,
          size: 10,
          font: fontBold,
          color: rgb(0, 0.47, 0.83)
        });

        // Item text
        const safeText = item.text ? item.text.replace(/\r?\n/g, ' ').substring(0, 100) : 'Highlighted concept';
        page.drawText(`"${safeText}"`, {
          x: 120,
          y,
          size: 10,
          font: fontOblique,
          color: rgb(0.15, 0.15, 0.15)
        });
        y -= 14;

        if (item.note) {
          const safeNote = item.note.replace(/\r?\n/g, ' ').substring(0, 120);
          page.drawText(`Note: ${safeNote}`, {
            x: 120,
            y,
            size: 9,
            font: fontRegular,
            color: rgb(0.35, 0.4, 0.45)
          });
          y -= 14;
        }

        y -= 6;
      }
      y -= 12;
    }

    const pdfBytes = await doc.save();
    this.downloadFile(pdfBytes, outputFileName, 'application/pdf');
    if (this.toasts) this.toasts.show('Exported Revision Sheet to PDF', 'success');
    return pdfBytes;
  }

  /**
   * 2. Export Revision Sheet as Markdown (.md)
   */
  exportRevisionMarkdown(outputFileName = 'Docly_Revision_Notes.md') {
    const highlights = this.study.getAllHighlights();
    const activeDoc = this.store && typeof this.store.getState === 'function' ?
      this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId) : null;
    const docTitle = activeDoc ? (activeDoc.title || 'Course Document') : 'Study Document';

    let md = `# Revision Notes: ${docTitle}\n\n`;
    md += `*Generated by Docly Student Study Engine on ${new Date().toLocaleDateString()}*\n\n`;
    md += `### Highlights Summary (${highlights.length} total)\n\n`;

    const grouped = {};
    highlights.forEach((hl) => {
      if (!grouped[hl.tag]) grouped[hl.tag] = [];
      grouped[hl.tag].push(hl);
    });

    for (const tagId of Object.keys(grouped)) {
      const tagInfo = this.study.getTag(tagId);
      const items = grouped[tagId];

      md += `## ${tagInfo.label} (${items.length})\n\n`;
      items.forEach((item) => {
        md += `#### Page ${item.pageNum}\n`;
        if (item.text) {
          md += `> ${item.text.replace(/\n/g, '\n> ')}\n\n`;
        }
        if (item.note) {
          md += `- **Note**: ${item.note}\n`;
        }
        md += `\n`;
      });
    }

    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    this.downloadFile(blob, outputFileName, 'text/markdown');
    if (this.toasts) this.toasts.show('Exported Revision Notes to Markdown', 'success');
    return md;
  }

  /**
   * 3. Export to Anki Flashcard Deck (CSV)
   * Format: Front,Back,Tag
   */
  exportAnkiDeck(outputFileName = 'Docly_Anki_Deck.csv') {
    const highlights = this.study.getAllHighlights();

    let csv = `Front,Back,Tags\n`;
    highlights.forEach((hl) => {
      const tagInfo = this.study.getTag(hl.tag);
      const front = `Page ${hl.pageNum} [${tagInfo.label}]: ${hl.text || 'Key Concept'}`.replace(/"/g, '""');
      const back = (hl.note || hl.text || 'Review this concept').replace(/"/g, '""');
      const tag = tagInfo.label.replace(/\s+/g, '_');

      csv += `"${front}","${back}","Docly_${tag}"\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    this.downloadFile(blob, outputFileName, 'text/csv');
    if (this.toasts) this.toasts.show('Exported Anki Flashcard Deck (CSV)', 'success');
    return csv;
  }

  downloadFile(content, fileName, mimeType) {
    if (typeof window === 'undefined') return;
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
