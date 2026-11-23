/**
 * Docly Mask Manager
 * Manages background masking of original PDF canvas pixels and renders committed edited runs.
 */

export class MaskManager {
  constructor(overlay, store) {
    this.overlay = overlay;
    this.store = store;
  }

  /**
   * Render or update a committed text mask over a specific line.
   */
  renderMask(editData) {
    const {
      lineId,
      left,
      top,
      width,
      height,
      maskBg,
      color,
      fontSizePx,
      fontFamily,
      fontWeight,
      fontStyle,
      letterSpacing = 'normal',
      text
    } = editData;

    let mask = this.overlay.querySelector(`[data-mask-for="${lineId}"]`);
    if (!mask) {
      mask = document.createElement('div');
      mask.className = 'committed-text-mask';
      mask.setAttribute('data-mask-for', lineId);
      this.overlay.appendChild(mask);
    }

    mask.style.left = `${Math.max(0, left)}px`;
    mask.style.top = `${Math.max(0, top)}px`;
    mask.style.minWidth = `${Math.max(width, 16)}px`;
    mask.style.minHeight = `${Math.max(height, 14)}px`;
    mask.style.backgroundColor = maskBg;
    mask.style.color = color;
    mask.style.fontFamily = fontFamily;
    mask.style.fontSize = `${fontSizePx}px`;
    mask.style.fontWeight = fontWeight;
    mask.style.fontStyle = fontStyle;
    mask.style.letterSpacing = letterSpacing;
    mask.style.whiteSpace = 'pre';
    mask.style.pointerEvents = 'none'; // Clicks pass through to the interactive block below

    mask.textContent = text;
    return mask;
  }

  removeMask(lineId) {
    const mask = this.overlay.querySelector(`[data-mask-for="${lineId}"]`);
    if (mask && mask.parentNode) {
      mask.parentNode.removeChild(mask);
    }
  }

  clear() {
    this.overlay.querySelectorAll('.committed-text-mask').forEach((m) => m.remove());
  }
}
