/**
 * Docly Font Resolver
 * Robust font detection, PostScript name extraction, subset prefix stripping,
 * metric-compatible font mapping (Arimo, Tinos, Cousine, Carlito, Caladea),
 * and bundled TTF path resolution for WYSIWYG export.
 */

export const FontResolver = {
  /**
   * Strip 6-letter subset prefix e.g. "ABCDEF+Calibri-Bold" -> "Calibri-Bold"
   */
  cleanPostScriptName(name) {
    if (!name) return '';
    return name.replace(/^[A-Z]{6}\+/, '');
  },

  /**
   * Resolve complete font metadata for a text item.
   * @param {Object} item - Text item from PDF.js getTextContent()
   * @param {Object} page - PDFPageProxy
   * @param {Object} textContent - textContent from page.getTextContent()
   */
  resolveFont(item, page, textContent) {
    let fontObj = null;
    if (page && page.commonObjs && page.commonObjs.has(item.fontName)) {
      fontObj = page.commonObjs.get(item.fontName);
    }

    const style = (textContent && textContent.styles && textContent.styles[item.fontName]) || {};

    const rawName = fontObj && fontObj.name ? fontObj.name : item.fontName || '';
    const cleanName = this.cleanPostScriptName(rawName);
    const lowerName = cleanName.toLowerCase();
    const styleFamily = (style.fontFamily || '').toLowerCase();

    // 1. Determine font classification (Serif, Mono, Sans)
    let fontCategory = 'sans';
    if (
      lowerName.includes('serif') ||
      lowerName.includes('times') ||
      lowerName.includes('georgia') ||
      lowerName.includes('garamond') ||
      lowerName.includes('cambria') ||
      lowerName.includes('minion') ||
      lowerName.includes('baskerville') ||
      lowerName.includes('palatino') ||
      lowerName.includes('roman') ||
      lowerName.includes('caladea') ||
      lowerName.includes('tinos') ||
      styleFamily === 'serif'
    ) {
      fontCategory = 'serif';
    } else if (
      lowerName.includes('mono') ||
      lowerName.includes('courier') ||
      lowerName.includes('consolas') ||
      lowerName.includes('menlo') ||
      lowerName.includes('cousine') ||
      lowerName.includes('code') ||
      styleFamily === 'monospace'
    ) {
      fontCategory = 'mono';
    }

    // 2. Metric-compatible bundled open font family mapping
    let primaryFamily = 'Arimo';
    let fallbackStack = 'Arial, -apple-system, sans-serif';

    if (fontCategory === 'serif') {
      if (lowerName.includes('cambria') || lowerName.includes('caladea')) {
        primaryFamily = 'Caladea';
        fallbackStack = 'Cambria, Georgia, serif';
      } else {
        primaryFamily = 'Tinos';
        fallbackStack = '"Times New Roman", Times, Georgia, serif';
      }
    } else if (fontCategory === 'mono') {
      primaryFamily = 'Cousine';
      fallbackStack = '"Courier New", Courier, Consolas, monospace';
    } else {
      if (lowerName.includes('calibri') || lowerName.includes('carlito')) {
        primaryFamily = 'Carlito';
        fallbackStack = 'Calibri, "Segoe UI", Arial, sans-serif';
      } else {
        primaryFamily = 'Arimo';
        fallbackStack = 'Arial, Helvetica, -apple-system, sans-serif';
      }
    }

    // 3. Determine font weight & style strictly from font metadata (never guess by size!)
    let isBold = false;
    let fontWeight = '400';

    if (
      lowerName.includes('bold') ||
      lowerName.includes('black') ||
      lowerName.includes('heavy') ||
      lowerName.includes('w7') ||
      lowerName.includes('w8') ||
      lowerName.includes('w9') ||
      (fontObj && fontObj.bold)
    ) {
      isBold = true;
      fontWeight = '700';
    } else if (lowerName.includes('semibold') || lowerName.includes('demi')) {
      isBold = true;
      fontWeight = '600';
    } else if (lowerName.includes('medium')) {
      fontWeight = '500';
    } else if (lowerName.includes('light') || lowerName.includes('thin')) {
      fontWeight = '300';
    }

    let isItalic = false;
    if (
      lowerName.includes('italic') ||
      lowerName.includes('oblique') ||
      lowerName.includes('-it') ||
      (fontObj && fontObj.italic)
    ) {
      isItalic = true;
    }

    // Font-family stack: mapped bundled open font first, then fallback
    const fontFamily = `"${primaryFamily}", ${fallbackStack}`;

    // Path to bundled TrueType font file for pdf-lib embedding
    const ttfFile = this.getBundledTtfPath(primaryFamily, isBold, isItalic);

    return {
      rawName,
      cleanName,
      fontCategory,
      primaryFamily,
      fontFamily,
      fontWeight,
      fontStyle: isItalic ? 'italic' : 'normal',
      isBold,
      isItalic,
      ttfFile,
      ascent: style.ascent || (fontCategory === 'serif' ? 0.92 : 0.82),
      descent: style.descent || -0.22
    };
  },

  /**
   * Get relative path to the local bundled TTF file for pdf-lib export.
   */
  getBundledTtfPath(family, isBold, isItalic) {
    if (family === 'Tinos') {
      if (isBold && isItalic) return 'assets/fonts/Tinos-BoldItalic.ttf';
      if (isBold) return 'assets/fonts/Tinos-Bold.ttf';
      if (isItalic) return 'assets/fonts/Tinos-Italic.ttf';
      return 'assets/fonts/Tinos-Regular.ttf';
    }
    if (family === 'Carlito') {
      if (isBold && isItalic) return 'assets/fonts/Carlito-BoldItalic.ttf';
      if (isBold) return 'assets/fonts/Carlito-Bold.ttf';
      if (isItalic) return 'assets/fonts/Carlito-Italic.ttf';
      return 'assets/fonts/Carlito-Regular.ttf';
    }
    if (family === 'Caladea') {
      if (isBold && isItalic) return 'assets/fonts/Caladea-BoldItalic.ttf';
      if (isBold) return 'assets/fonts/Caladea-Bold.ttf';
      if (isItalic) return 'assets/fonts/Caladea-Italic.ttf';
      return 'assets/fonts/Caladea-Regular.ttf';
    }
    if (family === 'Cousine') {
      if (isBold && isItalic) return 'assets/fonts/Cousine-BoldItalic.ttf';
      if (isBold) return 'assets/fonts/Cousine-Bold.ttf';
      if (isItalic) return 'assets/fonts/Cousine-Italic.ttf';
      return 'assets/fonts/Cousine-Regular.ttf';
    }
    // Arimo (Variable)
    if (isItalic) return 'assets/fonts/Arimo-Italic-Variable.ttf';
    return 'assets/fonts/Arimo-Variable.ttf';
  }
};
