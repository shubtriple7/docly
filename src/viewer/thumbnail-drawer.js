/**
 * Docly Thumbnail Drawer
 * Generates and caches page thumbnails, tracks active page, handles page jump.
 */

export class ThumbnailDrawer {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.cache = new Map(); // pageNum -> thumbnail dataURL / canvas
    this.container = null;
    this.activePageNum = 1;
  }

  init(containerElement) {
    this.container = containerElement;
    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  clear() {
    this.cache.clear();
    if (this.container) {
      this.container.innerHTML = '';
    }
  }

  async renderThumbnail(page, pageNum) {
    if (!this.container) return;

    let itemWrap = this.container.querySelector(`[data-thumb-page="${pageNum}"]`);
    if (!itemWrap) {
      itemWrap = document.createElement('div');
      itemWrap.className = `thumb-item ${pageNum === this.activePageNum ? 'active' : ''}`;
      itemWrap.dataset.thumbPage = String(pageNum);
      itemWrap.innerHTML = `
        <div class="thumb-canvas-box"></div>
        <span class="thumb-page-label">${pageNum}</span>
      `;

      itemWrap.addEventListener('click', () => {
        this.setActivePage(pageNum);
        this.eventBus.emit('page:jump', pageNum);
      });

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
      const scale = 0.22;
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      const ctx = canvas.getContext('2d');

      await page.render({ canvasContext: ctx, viewport }).promise;

      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      this.cache.set(pageNum, dataUrl);

      box.innerHTML = '';
      const img = document.createElement('img');
      img.src = dataUrl;
      img.className = 'thumb-img';
      box.appendChild(img);
    } catch (err) {
      console.warn(`Failed rendering thumbnail for page ${pageNum}:`, err);
    }
  }

  setActivePage(pageNum) {
    this.activePageNum = pageNum;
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

  setTotalPages(count) {
    this.totalPages = count;
  }
}
