/**
 * Docly Metric Matcher
 * Computes exact letter-spacing, sub-pixel baseline alignment, and font metrics
 * using off-screen canvas measureText to achieve 1:1 visual match with PDF original.
 */

let measureCanvas = null;
let measureCtx = null;

function getContext() {
  if (!measureCanvas) {
    measureCanvas = document.createElement('canvas');
    measureCanvas.width = 100;
    measureCanvas.height = 100;
    measureCtx = measureCanvas.getContext('2d', { willReadFrequently: true });
  }
  return measureCtx;
}

export const MetricMatcher = {
  /**
   * Measure text width with a specific font configuration using canvas 2D context.
   */
  measureWidth(text, fontFamily, fontSizePx, fontWeight = '400', fontStyle = 'normal') {
    const ctx = getContext();
    ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px "${fontFamily}", sans-serif`;
    return ctx.measureText(text).width;
  },

  /**
   * Calculate letter-spacing and micro-scale to match target rendered width exactly.
   * @param {string} text - The line text
   * @param {number} targetWidth - Target width in viewport pixels
   * @param {string} fontFamily - Primary font family name
   * @param {number} fontSizePx - Font size in viewport pixels
   * @param {string} fontWeight - e.g. '400', '700'
   * @param {string} fontStyle - 'normal' or 'italic'
   */
  matchMetrics(
    text,
    targetWidth,
    fontFamily,
    fontSizePx,
    fontWeight = '400',
    fontStyle = 'normal'
  ) {
    if (!text || text.length <= 1 || targetWidth <= 0) {
      return {
        fontSizePx,
        letterSpacingPx: 0,
        measuredWidth: targetWidth
      };
    }

    const ctx = getContext();
    ctx.font = `${fontStyle} ${fontWeight} ${fontSizePx}px "${fontFamily}", sans-serif`;
    const initialWidth = ctx.measureText(text).width;

    if (Math.abs(initialWidth - targetWidth) < 0.5) {
      return {
        fontSizePx,
        letterSpacingPx: 0,
        measuredWidth: initialWidth
      };
    }

    // Micro-adjust font size by under 1% if width delta is significant
    let finalFontSize = fontSizePx;
    let baseWidth = initialWidth;
    const ratio = targetWidth / initialWidth;

    if (ratio < 0.99 || ratio > 1.01) {
      // Clamp adjustment strictly within 0.99 to 1.01 (<1%)
      const clampedScale = Math.min(1.009, Math.max(0.991, ratio));
      finalFontSize = fontSizePx * clampedScale;
      ctx.font = `${fontStyle} ${fontWeight} ${finalFontSize}px "${fontFamily}", sans-serif`;
      baseWidth = ctx.measureText(text).width;
    }

    // Distribute remaining difference across letter spacing
    const delta = targetWidth - baseWidth;
    const letterCount = Math.max(1, text.length - 1);
    const letterSpacingPx = delta / letterCount;

    return {
      fontSizePx: Math.round(finalFontSize * 100) / 100,
      letterSpacingPx: Math.round(letterSpacingPx * 1000) / 1000,
      measuredWidth: baseWidth
    };
  },

  /**
   * Calculate precise CSS top from baseline Y and font ascent.
   */
  getTopFromBaseline(baselineY, fontSizePx, ascent = 0.82) {
    return Math.round((baselineY - ascent * fontSizePx) * 10) / 10;
  }
};
