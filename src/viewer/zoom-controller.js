/**
 * Docly Zoom Controller
 * Manages document zoom levels, anchor preservation, smooth gestures, and sharp re-renders.
 * Eliminates permanent CSS transform scaling so canvases render at true 1:1 device pixels.
 */

export class ZoomController {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.minZoom = 25;
    this.maxZoom = 400;
    this.gestureTimer = null;
    this.isGesturing = false;
  }

  init() {
    this.bindWheelZoom();
    const slider = document.getElementById('zoom-range-slider');
    slider?.addEventListener('input', () => this.setZoom(slider.valueAsNumber));
    document.getElementById('status-zoom-out')?.addEventListener('click', () => this.zoomOut());
    document.getElementById('status-zoom-in')?.addEventListener('click', () => this.zoomIn());
  }

  bindWheelZoom() {
    const stage = document.getElementById('editor-stage');
    if (!stage) return;

    stage.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey) {
          e.preventDefault();
          const current = this.store.getState().zoomLevel || 100;
          const delta = e.deltaY < 0 ? 10 : -10;
          const next = Math.max(this.minZoom, Math.min(this.maxZoom, current + delta));
          this.setZoom(next, e.clientX, e.clientY, true);
        }
      },
      { passive: false }
    );
  }

  setZoom(level, anchorX = null, anchorY = null, isGesture = false) {
    const clamped = Math.max(this.minZoom, Math.min(this.maxZoom, Math.round(level)));
    const previousZoom = this.store.getState().zoomLevel || 100;

    // Viewport anchor preservation
    const stage = document.getElementById('editor-stage');
    const stageRect = stage ? stage.getBoundingClientRect() : null;
    const targetX =
      anchorX !== null && stageRect ? anchorX - stageRect.left : stage ? stage.clientWidth / 2 : 0;
    const targetY =
      anchorY !== null && stageRect ? anchorY - stageRect.top : stage ? stage.clientHeight / 2 : 0;

    const prevRatio = previousZoom / 100;
    const newRatio = clamped / 100;
    const docX = stage ? (stage.scrollLeft + targetX) / prevRatio : 0;
    const docY = stage ? (stage.scrollTop + targetY) / prevRatio : 0;

    this.store.setState({ zoomLevel: clamped });
    this.updateUIControls(clamped);

    const viewport = document.getElementById('paper-viewport');
    const isDocxOrSheet =
      document.body.getAttribute('data-app-view') === 'editor' &&
      !document.getElementById('docx-container')?.classList.contains('hidden');

    if (isGesture) {
      this.isGesturing = true;
      // Instant temporary CSS transform feedback during gesture
      if (viewport) {
        viewport.style.transform = `scale(${newRatio / prevRatio})`;
        viewport.style.transformOrigin = `${targetX}px ${targetY}px`;
      }

      if (this.gestureTimer) clearTimeout(this.gestureTimer);
      this.gestureTimer = setTimeout(() => {
        this.isGesturing = false;
        if (viewport) {
          viewport.style.transform = 'none';
          viewport.style.transformOrigin = '';
        }
        if (stage) {
          stage.scrollLeft = Math.round(docX * newRatio - targetX);
          stage.scrollTop = Math.round(docY * newRatio - targetY);
        }
        this.eventBus.emit('zoom:changed', { zoomLevel: clamped, previousZoom });
      }, 150);
      return;
    }

    // Direct zoom change (ribbon buttons, slider, presets)
    if (viewport) {
      if (isDocxOrSheet) {
        // For DOCX / non-canvas documents, CSS scale is appropriate
        viewport.style.transform = `scale(${newRatio})`;
        viewport.style.transformOrigin = 'top center';
      } else {
        // For PDF, strictly NO CSS transform; sharp canvas re-rendering handles sizing
        viewport.style.transform = 'none';
        viewport.style.transformOrigin = '';
      }
    }

    if (stage) {
      stage.scrollLeft = Math.round(docX * newRatio - targetX);
      stage.scrollTop = Math.round(docY * newRatio - targetY);
    }

    return new Promise((resolve) => {
      const timer = setTimeout(resolve, 800);
      this.eventBus.once('pdf:rendered', () => {
        clearTimeout(timer);
        resolve();
      });
      this.eventBus.emit('zoom:changed', { zoomLevel: clamped, previousZoom });
    });
  }

  zoomIn(step = 10) {
    const current = this.store.getState().zoomLevel;
    this.setZoom(current + step);
  }

  zoomOut(step = 10) {
    const current = this.store.getState().zoomLevel;
    this.setZoom(current - step);
  }

  resetZoom() {
    this.setZoom(100);
  }

  fitWidth(stageElement, contentWidth = 794) {
    const stage = stageElement || document.getElementById('editor-stage');
    if (!stage) return;
    const stageWidth = stage.clientWidth - 80;
    const ratio = Math.floor((stageWidth / contentWidth) * 100);
    this.setZoom(ratio);
  }

  fitPage(stageElement, contentHeight = 1123) {
    const stage = stageElement || document.getElementById('editor-stage');
    if (!stage) return;
    const stageHeight = stage.clientHeight - 80;
    const ratio = Math.floor((stageHeight / contentHeight) * 100);
    this.setZoom(ratio);
  }

  updateUIControls(level) {
    const zoomLabel = document.getElementById('status-zoom-val');
    if (zoomLabel) {
      zoomLabel.textContent = `${level}%`;
    }

    const zoomSlider = document.getElementById('zoom-range-slider');
    if (zoomSlider) {
      zoomSlider.value = String(level);
    }
  }
}
