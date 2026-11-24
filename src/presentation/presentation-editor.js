/**
 * Docly Presentation Editor (PPTX style)
 * Full slide lifecycle: add, delete, duplicate, reorder, layouts, shapes,
 * text boxes, images, speaker notes, themes, and interactive slideshow mode.
 */

export class PresentationEditor {
  constructor(store, eventBus, toasts) {
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
    this.container = null;

    this.slides = [];
    this.activeSlideIndex = 0;
    this.currentTheme = 'theme-modern-white';
    this.isSlideshowActive = false;
  }

  get deck() {
    return {
      slides: this.slides,
      theme: this.currentTheme
    };
  }

  init(container = null) {
    if (container) this.container = container;
    if (!this.container) return;
    this.createDefaultDeck();
    this.render();
    this.bindEvents();
  }

  createDefaultDeck() {
    this.slides = [
      {
        id: 'slide_1',
        layout: 'title',
        title: 'Docly Presentations',
        subtitle: 'Dynamic slide deck and visuals (.pptx)',
        body: '',
        notes: 'Welcome to Docly Presentations. Use Arrow keys to navigate slides.',
        shapes: []
      },
      {
        id: 'slide_2',
        layout: 'content',
        title: 'Key Capabilities',
        subtitle: '',
        body: '<ul><li>Slide creation & reordering</li><li>Shapes, tables and rich text boxes</li><li>Full-screen presentation mode</li><li>Offline export to PDF and presentation formats</li></ul>',
        notes: 'Highlight the 100% offline workflow.',
        shapes: []
      }
    ];
    this.activeSlideIndex = 0;
  }

  render() {
    if (!this.container) return;

    this.container.innerHTML = `
      <div class="pres-editor-layout">
        <!-- Left: Slide Thumbnails Panel -->
        <aside class="pres-thumbnails-sidebar">
          <div class="pres-thumb-header">
            <span class="pres-thumb-title">SLIDES (${this.slides.length})</span>
            <div class="pres-thumb-actions">
              <button class="pres-btn-icon" id="pres-add-slide-btn" title="Add Slide (+)">+</button>
              <button class="pres-btn-icon" id="pres-dup-slide-btn" title="Duplicate Slide">dup</button>
              <button class="pres-btn-icon" id="pres-del-slide-btn" title="Delete Slide">&times;</button>
            </div>
          </div>
          <div class="pres-thumbnails-list" id="pres-thumbnails-list">
            <!-- Rendered thumbnails -->
          </div>
        </aside>

        <!-- Center: Slide Viewport -->
        <main class="pres-stage-viewport">
          <div class="pres-slide-wrapper ${this.currentTheme}" id="pres-slide-stage">
            <!-- Active slide content rendered dynamically -->
          </div>

          <!-- Bottom: Speaker Notes Drawer -->
          <div class="pres-notes-drawer">
            <div class="pres-notes-header">
              <span>Speaker Notes</span>
            </div>
            <textarea id="pres-speaker-notes-input" placeholder="Click to add speaker notes for this slide..."></textarea>
          </div>
        </main>
      </div>

      <!-- Fullscreen Slideshow Overlay -->
      <div id="pres-slideshow-overlay" class="pres-slideshow-overlay hidden">
        <button id="pres-exit-slideshow-btn" class="pres-slideshow-exit-btn" title="Exit Slideshow (Esc)">&times; Exit</button>
        <div class="pres-slideshow-content" id="pres-slideshow-content"></div>
        <div class="pres-slideshow-nav">
          <button id="pres-ss-prev" class="btn-subtle">&larr; Prev</button>
          <span id="pres-ss-counter">1 / 1</span>
          <button id="pres-ss-next" class="btn-subtle">Next &rarr;</button>
        </div>
      </div>
    `;

    this.renderThumbnails();
    this.renderActiveSlide();
  }

  renderThumbnails() {
    const list = this.container.querySelector('#pres-thumbnails-list');
    if (!list) return;

    list.innerHTML = this.slides
      .map(
        (slide, idx) => `
        <div class="pres-thumb-item ${idx === this.activeSlideIndex ? 'active' : ''}" data-slide-index="${idx}">
          <span class="pres-thumb-num">${idx + 1}</span>
          <div class="pres-thumb-preview ${this.currentTheme}">
            <div class="thumb-title">${escapeHtml(slide.title || 'Untitled')}</div>
          </div>
        </div>
      `
      )
      .join('');
  }

  renderActiveSlide() {
    const stage = this.container.querySelector('#pres-slide-stage');
    const notesInput = this.container.querySelector('#pres-speaker-notes-input');
    const current = this.slides[this.activeSlideIndex];
    if (!stage || !current) return;

    if (notesInput) {
      notesInput.value = current.notes || '';
    }

    if (current.layout === 'title') {
      stage.innerHTML = `
        <div class="slide-content-layout layout-title">
          <div class="slide-title-box" contenteditable="true" data-field="title" placeholder="Click to add title">${current.title}</div>
          <div class="slide-subtitle-box" contenteditable="true" data-field="subtitle" placeholder="Click to add subtitle">${current.subtitle || ''}</div>
          <div class="slide-shapes-container" id="pres-shapes-mount"></div>
        </div>
      `;
    } else if (current.layout === 'two-column') {
      stage.innerHTML = `
        <div class="slide-content-layout layout-two-column">
          <div class="slide-title-box" contenteditable="true" data-field="title">${current.title}</div>
          <div class="two-col-grid">
            <div class="slide-col" contenteditable="true" data-field="col1">${current.col1 || 'Left column content...'}</div>
            <div class="slide-col" contenteditable="true" data-field="col2">${current.col2 || 'Right column content...'}</div>
          </div>
          <div class="slide-shapes-container" id="pres-shapes-mount"></div>
        </div>
      `;
    } else if (current.layout === 'blank') {
      stage.innerHTML = `
        <div class="slide-content-layout layout-blank">
          <div class="slide-shapes-container" id="pres-shapes-mount"></div>
        </div>
      `;
    } else {
      // Default: Title & Content
      stage.innerHTML = `
        <div class="slide-content-layout layout-content">
          <div class="slide-title-box" contenteditable="true" data-field="title" placeholder="Click to add title">${current.title}</div>
          <div class="slide-body-box" contenteditable="true" data-field="body" placeholder="Click to add text / bullet points">${current.body}</div>
          <div class="slide-shapes-container" id="pres-shapes-mount"></div>
        </div>
      `;
    }

    this.renderShapes();
    this.bindSlideEditing();
  }

  renderShapes() {
    const mount = this.container.querySelector('#pres-shapes-mount');
    const current = this.slides[this.activeSlideIndex];
    if (!mount || !current || !current.shapes) return;

    mount.innerHTML = current.shapes
      .map(
        (sh, idx) => `
        <div class="pres-slide-shape" data-shape-idx="${idx}" style="position: absolute; left: ${sh.x}px; top: ${sh.y}px; width: ${sh.w}px; height: ${sh.h}px; border: 2px solid ${sh.borderColor || '#0078d4'}; background: ${sh.bg || 'rgba(0,120,212,0.1)'}; border-radius: ${sh.type === 'circle' ? '50%' : '4px'}; display: flex; align-items: center; justify-content: center; padding: 6px; box-sizing: border-box;" contenteditable="true">
          ${sh.text || ''}
        </div>
      `
      )
      .join('');
  }

  bindSlideEditing() {
    const current = this.slides[this.activeSlideIndex];
    if (!current) return;

    this.container.querySelectorAll('[contenteditable="true"][data-field]').forEach((box) => {
      box.addEventListener('input', () => {
        const field = box.dataset.field;
        current[field] = box.innerHTML;
        this.renderThumbnails();
      });
    });

    const notes = this.container.querySelector('#pres-speaker-notes-input');
    if (notes) {
      notes.addEventListener('input', () => {
        current.notes = notes.value;
      });
    }
  }

  bindEvents() {
    // Add Slide
    this.container.querySelector('#pres-add-slide-btn')?.addEventListener('click', () => {
      this.addSlide();
    });

    // Duplicate Slide
    this.container.querySelector('#pres-dup-slide-btn')?.addEventListener('click', () => {
      this.duplicateSlide();
    });

    // Delete Slide
    this.container.querySelector('#pres-del-slide-btn')?.addEventListener('click', () => {
      this.deleteSlide();
    });

    // Thumbnail selection
    this.container.addEventListener('click', (e) => {
      const item = e.target.closest('.pres-thumb-item');
      if (item) {
        const idx = parseInt(item.dataset.slideIndex, 10);
        this.selectSlide(idx);
      }
    });

    // Slideshow navigation
    this.container.querySelector('#pres-exit-slideshow-btn')?.addEventListener('click', () => {
      this.exitSlideshow();
    });
    this.container.querySelector('#pres-ss-prev')?.addEventListener('click', () => {
      this.prevSlide();
    });
    this.container.querySelector('#pres-ss-next')?.addEventListener('click', () => {
      this.nextSlide();
    });

    // Fullscreen slideshow keyboard navigation
    window.addEventListener('keydown', (e) => {
      if (!this.isSlideshowActive) return;
      if (e.key === 'Escape') this.exitSlideshow();
      else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        this.nextSlide();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        this.prevSlide();
      }
    });
  }

  selectSlide(index) {
    if (index < 0 || index >= this.slides.length) return;
    this.activeSlideIndex = index;
    this.renderThumbnails();
    this.renderActiveSlide();
  }

  addSlide(layout = 'content') {
    const newSlide = {
      id: `slide_${Date.now()}`,
      layout,
      title: `Slide ${this.slides.length + 1}`,
      body: '<ul><li>Click to edit bullet points...</li></ul>',
      notes: '',
      shapes: []
    };
    this.slides.push(newSlide);
    this.activeSlideIndex = this.slides.length - 1;
    this.renderThumbnails();
    this.renderActiveSlide();
    if (this.toasts) this.toasts.show('Slide added', 'info', 1500);
  }

  duplicateSlide(index = this.activeSlideIndex) {
    const orig = this.slides[index];
    if (!orig) return;
    const cloned = JSON.parse(JSON.stringify(orig));
    cloned.id = `slide_${Date.now()}`;
    cloned.title = `${cloned.title} (Copy)`;
    this.slides.splice(index + 1, 0, cloned);
    this.activeSlideIndex = index + 1;
    this.renderThumbnails();
    this.renderActiveSlide();
    if (this.toasts) this.toasts.show('Slide duplicated', 'info', 1500);
  }

  deleteSlide(index = this.activeSlideIndex) {
    if (this.slides.length <= 1) {
      if (this.toasts) this.toasts.show('Cannot delete the last slide.', 'warning');
      return;
    }
    this.slides.splice(index, 1);
    this.activeSlideIndex = Math.max(0, Math.min(this.activeSlideIndex, this.slides.length - 1));
    this.renderThumbnails();
    this.renderActiveSlide();
    if (this.toasts) this.toasts.show('Slide deleted', 'info', 1500);
  }

  moveSlide(fromIdx, toIdx) {
    if (fromIdx < 0 || fromIdx >= this.slides.length || toIdx < 0 || toIdx >= this.slides.length) return;
    const [moved] = this.slides.splice(fromIdx, 1);
    this.slides.splice(toIdx, 0, moved);
    this.activeSlideIndex = toIdx;
    this.renderThumbnails();
    this.renderActiveSlide();
  }

  setLayout(layout) {
    const current = this.slides[this.activeSlideIndex];
    if (!current) return;
    current.layout = layout;
    this.renderActiveSlide();
    if (this.toasts) this.toasts.show(`Layout set to ${layout}`, 'info', 1500);
  }

  setTheme(themeName) {
    this.currentTheme = themeName;
    const stage = this.container.querySelector('#pres-slide-stage');
    if (stage) {
      stage.className = `pres-slide-wrapper ${this.currentTheme}`;
    }
    this.renderThumbnails();
    if (this.toasts) this.toasts.show(`Theme updated to ${themeName}`, 'info', 1500);
  }

  addShape(type = 'rectangle') {
    return this.insertShape(type);
  }

  addTextBox(text = 'Type text here...') {
    return this.insertTextBox(text);
  }

  addImage(src = null) {
    return this.insertImage(src);
  }

  insertTextBox() {
    const current = this.slides[this.activeSlideIndex];
    if (!current) return;
    current.shapes = current.shapes || [];
    current.shapes.push({
      type: 'textbox',
      x: 120,
      y: 120,
      w: 240,
      h: 60,
      text: 'Type text here...',
      bg: 'rgba(255,255,255,0.9)',
      borderColor: '#0078d4'
    });
    this.renderShapes();
    if (this.toasts) this.toasts.show('Text box inserted', 'info', 1500);
  }

  insertShape(type = 'rectangle') {
    const current = this.slides[this.activeSlideIndex];
    if (!current) return;
    current.shapes = current.shapes || [];
    current.shapes.push({
      type,
      x: 200,
      y: 180,
      w: 160,
      h: 100,
      text: '',
      bg: 'rgba(0,120,212,0.15)',
      borderColor: '#0078d4'
    });
    this.renderShapes();
    if (this.toasts) this.toasts.show(`Shape (${type}) inserted`, 'info', 1500);
  }

  insertImage(src = null) {
    const current = this.slides[this.activeSlideIndex];
    if (!current) return;
    const placeholderImg = src || 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200" viewBox="0 0 300 200"><rect width="300" height="200" fill="%23e3f2fd"/><text x="150" y="105" text-anchor="middle" fill="%230288d1" font-size="16" font-family="sans-serif">Sample Image</text></svg>';
    current.shapes = current.shapes || [];
    current.shapes.push({
      type: 'image',
      x: 150,
      y: 100,
      w: 280,
      h: 180,
      text: `<img src="${placeholderImg}" style="width: 100%; height: 100%; object-fit: contain;">`,
      bg: 'transparent',
      borderColor: 'transparent'
    });
    this.renderShapes();
    if (this.toasts) this.toasts.show('Image inserted onto slide', 'info', 1500);
  }

  startSlideshow() {
    this.isSlideshowActive = true;
    const overlay = this.container.querySelector('#pres-slideshow-overlay');
    if (!overlay) return;
    overlay.classList.remove('hidden');
    this.renderSlideshowFrame();
  }

  exitSlideshow() {
    this.isSlideshowActive = false;
    const overlay = this.container.querySelector('#pres-slideshow-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  nextSlide() {
    if (this.activeSlideIndex < this.slides.length - 1) {
      this.selectSlide(this.activeSlideIndex + 1);
      if (this.isSlideshowActive) this.renderSlideshowFrame();
    }
  }

  prevSlide() {
    if (this.activeSlideIndex > 0) {
      this.selectSlide(this.activeSlideIndex - 1);
      if (this.isSlideshowActive) this.renderSlideshowFrame();
    }
  }

  renderSlideshowFrame() {
    const content = this.container.querySelector('#pres-slideshow-content');
    const counter = this.container.querySelector('#pres-ss-counter');
    const stage = this.container.querySelector('#pres-slide-stage');
    if (!content || !stage) return;

    content.innerHTML = `<div class="pres-slide-wrapper ${this.currentTheme} slideshow-scale">${stage.innerHTML}</div>`;
    if (counter) counter.textContent = `${this.activeSlideIndex + 1} / ${this.slides.length}`;
  }
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
