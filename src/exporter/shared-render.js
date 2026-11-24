/**
 * Docly Shared WYSIWYG Render Function
 * Used by BOTH on-screen canvas/DOM preview and pdf-lib exporter
 * so the on-screen render and downloaded PDF match with pixel accuracy.
 */

export function hexToRgb01(hex) {
  if (!hex || typeof hex !== 'string') return { r: 1, g: 1, b: 1 };
  let clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    clean = clean
      .split('')
      .map((c) => c + c)
      .join('');
  }
  const num = parseInt(clean, 16);
  if (isNaN(num)) return { r: 1, g: 1, b: 1 };
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255
  };
}

/**
 * Shared run render function.
 * @param {Object} run - Normalized run definition
 * @param {Object} target - Render target options:
 *   { type: 'dom', container } or
 *   { type: 'canvas', ctx } or
 *   { type: 'pdf-lib', page, embeddedFont, PDFLib }
 */
export function renderEditedRun(run, target) {
  if (!run || !target) return;

  if (target.type === 'dom') {
    // 1. DOM Overlay Mode
    const mask = document.createElement('div');
    mask.className = 'edited-text-mask';
    mask.setAttribute('data-mask-for', run.lineId || '');
    mask.style.position = 'absolute';
    mask.style.left = `${run.left}px`;
    mask.style.top = `${run.top}px`;
    mask.style.width = `${run.width}px`;
    mask.style.height = `${run.height}px`;
    mask.style.backgroundColor = run.bg || '#ffffff';
    mask.style.color = run.color || '#000000';
    mask.style.fontFamily = `"${run.primaryFamily}", ${run.fontFamily}`;
    mask.style.fontSize = `${run.fontSizePx}px`;
    mask.style.fontWeight = run.fontWeight || '400';
    mask.style.fontStyle = run.fontStyle || 'normal';
    mask.style.letterSpacing = run.letterSpacingPx ? `${run.letterSpacingPx}px` : 'normal';
    mask.style.lineHeight = `${run.height}px`;
    mask.style.whiteSpace = 'pre';
    mask.style.textRendering = 'geometricPrecision';
    mask.style.webkitFontSmoothing = 'antialiased';
    mask.style.opacity = '0.999';
    mask.style.pointerEvents = 'none';
    mask.style.zIndex = '12';
    if (run.rotationDeg && Math.abs(run.rotationDeg) > 0.5) {
      mask.style.transform = `rotate(${-run.rotationDeg}deg) translateZ(0)`;
      mask.style.transformOrigin = '0 0';
    } else {
      mask.style.transform = 'translateZ(0)';
    }
    mask.textContent = run.text;
    target.container.appendChild(mask);
    return mask;
  }

  if (target.type === 'canvas') {
    // 2. 2D Canvas Mode
    const ctx = target.ctx;
    ctx.save();
    if (run.rotationRad && Math.abs(run.rotationRad) > 0.01) {
      ctx.translate(run.left, run.top);
      ctx.rotate(-run.rotationRad);
      ctx.translate(-run.left, -run.top);
    }
    // Background mask
    ctx.fillStyle = run.bg || '#ffffff';
    ctx.fillRect(run.left, run.top, run.width, run.height);

    // Text at baseline
    ctx.fillStyle = run.color || '#000000';
    ctx.font = `${run.fontStyle || 'normal'} ${run.fontWeight || '400'} ${run.fontSizePx}px "${run.primaryFamily}", sans-serif`;
    if (run.letterSpacingPx && 'letterSpacing' in ctx) {
      ctx.letterSpacing = `${run.letterSpacingPx}px`;
    }
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(
      run.text,
      run.baselineX || run.left,
      run.baselineY || run.top + run.fontSizePx * 0.8
    );
    ctx.restore();
    return;
  }

  if (target.type === 'pdf-lib') {
    // 3. pdf-lib Document Export Mode
    const page = target.page;
    const embeddedFont = target.embeddedFont;
    const PDFLib = target.PDFLib || (typeof window !== 'undefined' ? window.PDFLib : null);
    const rgb = PDFLib ? PDFLib.rgb : (r, g, b) => ({ type: 'RGB', red: r, green: g, blue: b });
    const degrees = PDFLib && typeof PDFLib.degrees === 'function' ? PDFLib.degrees : (deg) => ({ type: 'Degrees', angle: deg });

    const bg = hexToRgb01(run.bg);
    const fg = hexToRgb01(run.color);
    const rotateParam = run.rotationDeg && Math.abs(run.rotationDeg) > 0.5 ? degrees(run.rotationDeg) : undefined;

    // Draw background occlusion rectangle mask
    const pdfDescent = (run.pdfFontSize || 12) * 0.25;
    page.drawRectangle({
      x: run.pdfX,
      y: run.pdfY - pdfDescent,
      width: Math.max(run.pdfWidth, 20),
      height: Math.max(run.pdfHeight, (run.pdfFontSize || 12) * 1.25),
      color: rgb(bg.r, bg.g, bg.b),
      rotate: rotateParam
    });

    // Draw replacement text at exact baseline
    page.drawText(run.text, {
      x: run.pdfX,
      y: run.pdfY,
      size: run.pdfFontSize || 12,
      font: embeddedFont,
      color: rgb(fg.r, fg.g, fg.b),
      rotate: rotateParam
    });
  }
}
