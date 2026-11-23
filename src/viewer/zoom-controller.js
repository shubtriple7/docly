/**
 * Docly Zoom Controller
 * Manages document zoom levels, fit-width/fit-page calculations and zoom events.
 */

export class ZoomController {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.minZoom = 25;
    this.maxZoom = 400;
  }

  setZoom(level) {
    const clamped = Math.max(this.minZoom, Math.min(this.maxZoom, Math.round(level)));
    this.store.setState({ zoomLevel: clamped });
    this.applyZoom(clamped);
    this.eventBus.emit('zoom:changed', clamped);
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
    if (!stageElement) return;
    const stageWidth = stageElement.clientWidth - 80;
    const ratio = Math.floor((stageWidth / contentWidth) * 100);
    this.setZoom(ratio);
  }

  fitPage(stageElement, contentHeight = 1123) {
    if (!stageElement) return;
    const stageHeight = stageElement.clientHeight - 80;
    const ratio = Math.floor((stageHeight / contentHeight) * 100);
    this.setZoom(ratio);
  }

  applyZoom(level) {
    const scale = level / 100;
    const viewport = document.getElementById('paper-viewport');
    if (viewport) {
      viewport.style.transform = `scale(${scale})`;
      viewport.style.transformOrigin = 'top center';
    }

    const zoomLabel = document.getElementById('zoom-percentage-label');
    if (zoomLabel) {
      zoomLabel.textContent = `${level}%`;
    }

    const zoomSlider = document.getElementById('status-zoom-slider');
    if (zoomSlider) {
      zoomSlider.value = String(level);
    }
  }
}
