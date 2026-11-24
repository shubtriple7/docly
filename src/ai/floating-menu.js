/**
 * Docly Floating Selection AI Menu
 * Appears contextually above highlighted text in PDF/document viewer.
 * Provides 9 quick actions (SVG icons, zero emojis).
 */

export class FloatingSelectionMenu {
  constructor(aiRouter, studyManager = null) {
    this.ai = aiRouter;
    this.study = studyManager;
    this.menuEl = null;
    this.selectedText = '';
    this.selectionRect = null;
    this.boundHandleSelection = this.handleSelectionChange.bind(this);
    this.init();
  }

  init() {
    this.createMenuElement();
    document.addEventListener('selectionchange', this.boundHandleSelection);
    document.addEventListener('pointerdown', (e) => {
      if (this.menuEl && !this.menuEl.contains(e.target) && !window.getSelection().isCollapsed) {
        // Allow selection to register
      } else if (this.menuEl && !this.menuEl.contains(e.target)) {
        this.hide();
      }
    });
  }

  createMenuElement() {
    if (document.getElementById('docly-floating-ai-menu')) {
      this.menuEl = document.getElementById('docly-floating-ai-menu');
      return;
    }

    const menu = document.createElement('div');
    menu.id = 'docly-floating-ai-menu';
    menu.className = 'docly-floating-ai-bar hidden';
    menu.style.position = 'fixed';
    menu.style.zIndex = '9999';
    menu.style.background = '#1e293b';
    menu.style.color = '#ffffff';
    menu.style.borderRadius = '8px';
    menu.style.boxShadow = '0 10px 25px rgba(0,0,0,0.3)';
    menu.style.padding = '4px 6px';
    menu.style.display = 'none';
    menu.style.alignItems = 'center';
    menu.style.gap = '2px';
    menu.style.fontFamily = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    menu.style.fontSize = '11px';

    menu.innerHTML = `
      <button class="float-btn" data-action="explain" title="Explain concept in detail">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
        <span>Explain</span>
      </button>
      <button class="float-btn" data-action="simplify" title="Explain in plain English">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
        <span>Simplify</span>
      </button>
      <button class="float-btn" data-action="summarize" title="Summarize passage">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="21" y1="10" x2="7" y2="10"/><line x1="21" y1="6" x2="3" y2="6"/><line x1="21" y1="14" x2="3" y2="14"/><line x1="21" y1="18" x2="7" y2="18"/></svg>
        <span>Summarize</span>
      </button>
      <button class="float-btn" data-action="translate" title="Translate selected text">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>
        <span>Translate</span>
      </button>
      <button class="float-btn" data-action="define" title="Define term">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        <span>Define</span>
      </button>
      <button class="float-btn" data-action="flashcard" title="Make SM-2 Flashcard">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2" ry="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/></svg>
        <span>Flashcard</span>
      </button>
      <button class="float-btn" data-action="5mark" title="Generate 5-Mark Answer & Scheme">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        <span>5-Mark</span>
      </button>
      <button class="float-btn" data-action="note" title="Insert as Sticky Note">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3z"/><polyline points="14 3 14 8 20 8"/></svg>
        <span>Note</span>
      </button>
      <button class="float-btn" data-action="copy" title="Copy text">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
        <span>Copy</span>
      </button>
    `;

    document.body.appendChild(menu);
    this.menuEl = menu;

    // Button styles and listeners
    menu.querySelectorAll('.float-btn').forEach((btn) => {
      btn.style.background = 'transparent';
      btn.style.border = 'none';
      btn.style.color = '#f1f5f9';
      btn.style.padding = '5px 8px';
      btn.style.borderRadius = '4px';
      btn.style.cursor = 'pointer';
      btn.style.display = 'flex';
      btn.style.alignItems = 'center';
      btn.style.gap = '4px';
      btn.style.transition = 'background 0.15s';

      btn.addEventListener('mouseenter', () => (btn.style.background = '#334155'));
      btn.addEventListener('mouseleave', () => (btn.style.background = 'transparent'));

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const action = btn.getAttribute('data-action');
        this.triggerAction(action);
      });
    });
  }

  handleSelectionChange() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      this.hide();
      return;
    }

    const text = sel.toString().trim();
    if (text.length < 3) {
      this.hide();
      return;
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    if (!rect || rect.width < 5 || rect.height < 5) {
      this.hide();
      return;
    }

    this.selectedText = text;
    this.selectionRect = rect;
    this.showAt(rect);
  }

  showAt(rect) {
    if (!this.menuEl) return;
    this.menuEl.style.display = 'flex';
    this.menuEl.classList.remove('hidden');

    const menuW = this.menuEl.offsetWidth || 560;
    const menuH = this.menuEl.offsetHeight || 34;

    let left = rect.left + rect.width / 2 - menuW / 2;
    left = Math.max(10, Math.min(window.innerWidth - menuW - 10, left));

    let top = rect.top - menuH - 8;
    if (top < 10) {
      top = rect.bottom + 8; // Flip below if offscreen top
    }

    this.menuEl.style.left = `${left}px`;
    this.menuEl.style.top = `${top}px`;
  }

  hide() {
    if (this.menuEl) {
      this.menuEl.style.display = 'none';
      this.menuEl.classList.add('hidden');
    }
  }

  triggerAction(action) {
    const text = this.selectedText;
    this.hide();
    if (!text) return;

    if (this.ai && typeof this.ai.handleFloatingAction === 'function') {
      this.ai.handleFloatingAction(action, text);
    }
  }
}
