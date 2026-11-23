/**
 * Docly Mask Manager
 * Manages background masking of original PDF canvas pixels and renders committed edited runs
 * using the shared WYSIWYG renderEditedRun pipeline.
 */

import { renderEditedRun } from '../exporter/shared-render.js';

export class MaskManager {
  constructor(overlay, store) {
    this.overlay = overlay;
    this.store = store;
  }

  /**
   * Render or update a committed text mask over a specific line.
   */
  renderMask(editData) {
    this.removeMask(editData.lineId);
    return renderEditedRun(editData, {
      type: 'dom',
      container: this.overlay
    });
  }

  removeMask(lineId) {
    if (!this.overlay) return;
    const mask = this.overlay.querySelector(`[data-mask-for="${lineId}"]`);
    if (mask && mask.parentNode) {
      mask.parentNode.removeChild(mask);
    }
  }
}
