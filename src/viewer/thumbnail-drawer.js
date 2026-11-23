/**
 * Docly Thumbnail Drawer
 * Generates and caches crisp 2x retina thumbnails, tracks active page, and handles page jump.
 */

export class ThumbnailDrawer {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.cache = new Map(); // pageNum -> thumbnail dataURL
    this.container = null;
    this.activePageNum = 1;
    this.totalPages = 0;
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

  setTotalPages(total) {
    this.totalPages = total;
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
}
