/**
 * Docly Font Resolver
 * Extracts real PostScript font names from PDF.js objects, strips subset prefixes,
 * maps to metric-compatible font families, and detects weights & styles.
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
   * @param {Object} item - Text item from PDF.js
   * @param {Object} page - PDFPageProxy
   * @param {Object} textContent - textContent from page.getTextContent()
   */
  resolveFont(item, page, _textContent) {
    let fontObj = null;
    if (page && page.commonObjs && page.commonObjs.has(item.fontName)) {
      fontObj = page.commonObjs.get(item.fontName);
    }

    const rawName = fontObj && fontObj.name ? fontObj.name : item.fontName || '';
    const cleanName = this.cleanPostScriptName(rawName);
    const lowerName = cleanName.toLowerCase();

    // Determine font classification (Serif, Sans, Mono)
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
      lowerName.includes('roman')
    ) {
      fontCategory = 'serif';
    } else if (
      lowerName.includes('mono') ||
      lowerName.includes('courier') ||
      lowerName.includes('consolas') ||
      lowerName.includes('menlo') ||
      lowerName.includes('code')
    ) {
      fontCategory = 'mono';
    }

    // Metric-compatible font mappings
    let primaryFamily = 'Arimo';
    let fallbackStack = 'Arial, -apple-system, sans-serif';

    if (fontCategory === 'serif') {
      if (lowerName.includes('cambria') || lowerName.includes('caladea')) {
        primaryFamily = 'Caladea';
        fallbackStack = 'Cambria, Georgia, serif';
      } else {
        primaryFamily = 'Tinos';
        fallbackStack = 'Georgia, "Times New Roman", Garamond, serif';
      }
    } else if (fontCategory === 'mono') {
      primaryFamily = 'Cousine';
      fallbackStack = '"JetBrains Mono", Consolas, "Courier New", monospace';
    } else {
      if (lowerName.includes('calibri') || lowerName.includes('carlito')) {
        primaryFamily = 'Carlito';
        fallbackStack = 'Calibri, "Segoe UI", sans-serif';
      } else {
        primaryFamily = 'Arimo';
        fallbackStack = 'Arial, Helvetica, -apple-system, sans-serif';
      }
    }

    // Preferred font-family: first try loaded embedded font if registered in document.fonts,
    // then mapped metric-compatible font, then family stack
    const loadedFamilyName = item.fontName;
    const fontFamily = loadedFamilyName
      ? `"${loadedFamilyName}", "${primaryFamily}", ${fallbackStack}`
      : `"${primaryFamily}", ${fallbackStack}`;

    // Determine font weight
    let fontWeight = '400';
    let isBold = false;

    if (
      lowerName.includes('bold') ||
      lowerName.includes('black') ||
      lowerName.includes('heavy') ||
      (fontObj && fontObj.bold)
    ) {
      fontWeight = '700';
      isBold = true;
    } else if (lowerName.includes('semibold') || lowerName.includes('demi')) {
      fontWeight = '600';
      isBold = true;
    } else if (lowerName.includes('medium')) {
      fontWeight = '500';
    } else if (lowerName.includes('light') || lowerName.includes('thin')) {
      fontWeight = '300';
    }

    // Determine font style
    let isItalic = false;
    if (
      lowerName.includes('italic') ||
      lowerName.includes('oblique') ||
      (fontObj && fontObj.italic)
    ) {
      isItalic = true;
    }

    return {
      rawName,
      cleanName,
      fontCategory,
      primaryFamily,
      fontFamily,
      fontWeight,
      isBold,
      isItalic
    };
  }
};
