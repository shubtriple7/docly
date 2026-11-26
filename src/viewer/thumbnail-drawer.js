/**
 * Docly Thumbnail Drawer
 * Generates and caches crisp 2x retina thumbnails,
 * supports HTML5 Drag-and-Drop page reordering,
 * provides per-page action controls (Rotate, Duplicate, Delete),
 * and tracks the active viewing page.
 */

export class ThumbnailDrawer {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.cache = new Map(); // pageNum -> thumbnail dataURL
    this.container = null;
    this.activePageNum = 1;
    this.totalPages = 0;
    this.pageManager = null;
    this.draggedPageNum = null;
  }

  setPageManager(pageManager) {
    this.pageManager = pageManager;
  }

  init(containerElement) {
    this.container = containerElement;
    if (this.container) {
      this.container.innerHTML = '';
      this.setupContainerHeader();
    }
  }

  setupContainerHeader() {
    if (!this.container) return;
    const existingHeader = this.container.parentElement.querySelector('.thumb-drawer-header');
    if (!existingHeader && this.container.parentElement) {
      const header = document.createElement('div');
      header.className = 'thumb-drawer-header';
      header.style.display = 'flex';
      header.style.justifyContent = 'space-between';
      header.style.alignItems = 'center';
      header.style.padding = '8px 12px';
      header.style.borderBottom = '1px solid rgba(255, 255, 255, 0.08)';
      header.style.fontSize = '12px';
      header.style.color = '#94a3b8';

      header.innerHTML = `
        <span style="font-weight: 600; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px;">Thumbnails</span>
        <div style="display: flex; gap: 4px;">
          <button id="btn-thumb-add-blank" title="Insert Blank Page" style="border: 1px solid #334155; background: #1e293b; color: #cbd5e1; border-radius: 4px; padding: 2px 6px; font-size: 11px; cursor: pointer;">+ Page</button>
        </div>
      `;

      this.container.parentElement.insertBefore(header, this.container);

      header.querySelector('#btn-thumb-add-blank').addEventListener('click', () => {
        if (this.pageManager) {
          this.pageManager.insertBlankPage();
        }
      });
    }
  }

  clear() {
    this.cache.clear();
    this.totalPages = 0;
    this.activePageNum = 1;
    this.eventBus.emit('page:active', { page: 1, total: 0 });
    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  setTotalPages(total) {
    this.totalPages = total;
    this.setActivePage(1);
  }

  async renderThumbnail(page, pageNum) {
    if (!this.container) return;

    let itemWrap = this.container.querySelector(`[data-thumb-page="${pageNum}"]`);
    if (!itemWrap) {
      itemWrap = document.createElement('div');
      itemWrap.className = `thumb-item ${pageNum === this.activePageNum ? 'active' : ''}`;
      itemWrap.dataset.thumbPage = String(pageNum);
      itemWrap.draggable = true;

      itemWrap.innerHTML = `
        <div class="thumb-canvas-box"></div>
        <div class="thumb-info-bar">
          <span class="thumb-page-label">${pageNum}</span>
          <div class="thumb-actions">
            <button class="thumb-btn-action" data-action="rotate" title="Rotate 90° CW">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
            </button>
            <button class="thumb-btn-action" data-action="duplicate" title="Duplicate Page">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            </button>
            <button class="thumb-btn-action" data-action="delete" title="Delete Page">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
            </button>
          </div>
        </div>
      `;

      // Jump to page on click
      itemWrap.addEventListener('click', (e) => {
        if (e.target.closest('.thumb-actions')) return;
        this.setActivePage(pageNum);
        this.eventBus.emit('page:jump', pageNum);
      });

      // Per-page action buttons
      itemWrap.querySelectorAll('.thumb-btn-action').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const action = btn.dataset.action;
          if (!this.pageManager) return;

          if (action === 'rotate') {
            this.pageManager.rotatePage(pageNum, 90);
          } else if (action === 'duplicate') {
            this.pageManager.duplicatePage(pageNum);
          } else if (action === 'delete') {
            this.pageManager.deletePage(pageNum);
          }
        });
      });

      // HTML5 Drag and Drop Reordering
      this.bindDragAndDrop(itemWrap, pageNum);

      this.container.appendChild(itemWrap);
    }

    const box = itemWrap.querySelector('.thumb-canvas-box');

    // Use cached render if available
    if (this.cache.has(pageNum)) {
      box.innerHTML = '';
      const cachedImg = document.createElement('img');
      cachedImg.src = this.cache.get(pageNum);
      cachedImg.className = 'thumb-img';
      box.appendChild(cachedImg);
      return;
    }

    try {
      const thumbScale = 0.22;
      const dpr = 2.0; // Render at 2x display size for retina sharpness
      const viewport = page.getViewport({ scale: thumbScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width * dpr);
      canvas.height = Math.round(viewport.height * dpr);
      const ctx = canvas.getContext('2d');

      const transform = [dpr, 0, 0, dpr, 0, 0];
      await page.render({ canvasContext: ctx, viewport, transform }).promise;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      this.cache.set(pageNum, dataUrl);

      // Release canvas memory
      canvas.width = 0;
      canvas.height = 0;

      box.innerHTML = '';
      const img = document.createElement('img');
      img.src = dataUrl;
      img.className = 'thumb-img';
      box.appendChild(img);
    } catch (err) {
      console.warn(`Failed rendering thumbnail for page ${pageNum}:`, err);
    }
  }

  bindDragAndDrop(itemWrap, pageNum) {
    itemWrap.addEventListener('dragstart', (e) => {
      this.draggedPageNum = pageNum;
      itemWrap.classList.add('dragging');
      e.dataTransfer.setData('text/plain', String(pageNum));
      e.dataTransfer.effectAllowed = 'move';
    });

    itemWrap.addEventListener('dragend', () => {
      itemWrap.classList.remove('dragging');
      this.container.querySelectorAll('.thumb-item').forEach((el) => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
      });
      this.draggedPageNum = null;
    });

    itemWrap.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';

      const rect = itemWrap.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;

      if (e.clientY < midY) {
        itemWrap.classList.add('drag-over-top');
        itemWrap.classList.remove('drag-over-bottom');
      } else {
        itemWrap.classList.add('drag-over-bottom');
        itemWrap.classList.remove('drag-over-top');
      }
    });

    itemWrap.addEventListener('dragleave', () => {
      itemWrap.classList.remove('drag-over-top', 'drag-over-bottom');
    });

    itemWrap.addEventListener('drop', (e) => {
      e.preventDefault();
      itemWrap.classList.remove('drag-over-top', 'drag-over-bottom');

      const fromPage = this.draggedPageNum || parseInt(e.dataTransfer.getData('text/plain'), 10);
      const toPage = pageNum;

      if (fromPage && toPage && fromPage !== toPage) {
        if (this.pageManager) {
          this.pageManager.reorderPage(fromPage, toPage);
        }
      }
    });
  }

  setActivePage(pageNum) {
    this.activePageNum = pageNum;
    this.eventBus.emit('page:active', { page: pageNum, total: this.totalPages });
    if (!this.container) return;

    this.container.querySelectorAll('.thumb-item').forEach((el) => {
      const p = parseInt(el.dataset.thumbPage, 10);
      if (p === pageNum) {
        el.classList.add('active');
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else {
        el.classList.remove('active');
      }
    });

    const statusPage = document.getElementById('status-page-info');
    if (statusPage && this.totalPages) {
      statusPage.textContent = `Page ${pageNum} of ${this.totalPages}`;
    }
  }
}
