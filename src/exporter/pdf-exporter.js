/**
 * Docly PDF Exporter
 * WYSIWYG export using pdf-lib + fontkit to embed matched bundled TTF fonts
 * so exported PDF matches the on-screen render exactly.
 */

import { renderEditedRun } from './shared-render.js';

export { renderEditedRun };

export class PdfExporter {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
    this.fontCache = new Map();
  }

  async loadFontBytes(ttfPath) {
    if (
      typeof window !== 'undefined' &&
      window.electronAPI &&
      typeof window.electronAPI.readFile === 'function'
    ) {
      try {
        const res = await window.electronAPI.readFile(ttfPath);
        if (res && res.bytes) return new Uint8Array(res.bytes);
      } catch {
        // Fall back to fetch
      }
    }
    // Web / local fetch fallback
    const res = await fetch(ttfPath);
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }

  async exportDocument(pdfBytes, editsMap, outputFileName = 'edited_document.pdf') {
    const PDFLib = window.PDFLib;
    if (!PDFLib) {
      throw new Error('pdf-lib is not available in window.');
    }

    const { PDFDocument, StandardFonts } = PDFLib;
    const pdfDoc = await PDFDocument.load(pdfBytes);

    // Register fontkit for custom font embedding
    if (typeof window !== 'undefined' && window.fontkit) {
      pdfDoc.registerFontkit(window.fontkit);
    }

    const pages = pdfDoc.getPages();
    const embeddedFontsCache = new Map();

    // Standard fallback fonts
    const stdHelvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const stdHelveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const stdTimes = await pdfDoc.embedFont(StandardFonts.TimesRoman);
    const stdCourier = await pdfDoc.embedFont(StandardFonts.Courier);

    // Apply all edits per page
    if (editsMap) {
      for (const pageNumStr of Object.keys(editsMap)) {
        const pageIdx = parseInt(pageNumStr, 10) - 1;
        if (pageIdx < 0 || pageIdx >= pages.length) continue;
        const page = pages[pageIdx];

        const pageEdits = editsMap[pageNumStr] || [];
        for (const edit of pageEdits) {
          let chosenFont = stdHelvetica;

          if (edit.ttfFile && window.fontkit) {
            try {
              if (embeddedFontsCache.has(edit.ttfFile)) {
                chosenFont = embeddedFontsCache.get(edit.ttfFile);
              } else {
                const bytes = await this.loadFontBytes(edit.ttfFile);
                chosenFont = await pdfDoc.embedFont(bytes);
                embeddedFontsCache.set(edit.ttfFile, chosenFont);
              }
            } catch (fontErr) {
              console.warn(
                `Could not embed custom TTF ${edit.ttfFile}, falling back to standard font:`,
                fontErr
              );
              if (edit.isBold) chosenFont = stdHelveticaBold;
              else if (edit.fontCategory === 'serif') chosenFont = stdTimes;
              else if (edit.fontCategory === 'mono') chosenFont = stdCourier;
            }
          } else {
            if (edit.isBold) chosenFont = stdHelveticaBold;
            else if (edit.fontCategory === 'serif') chosenFont = stdTimes;
            else if (edit.fontCategory === 'mono') chosenFont = stdCourier;
          }

          renderEditedRun(
            {
              text: edit.text || edit.newText || '',
              pdfX: edit.pdfX,
              pdfY: edit.pdfY,
              pdfWidth: edit.pdfWidth || edit.width || 100,
              pdfHeight: edit.pdfHeight || edit.height || 20,
              pdfFontSize: edit.pdfFontSize || 12,
              bg: edit.maskBg || edit.bg || '#ffffff',
              color: edit.color || '#000000',
              primaryFamily: edit.primaryFamily,
              fontFamily: edit.fontFamily
            },
            {
              type: 'pdf-lib',
              page,
              embeddedFont: chosenFont,
              PDFLib
            }
          );
        }
      }
    }

    const exportedBytes = await pdfDoc.save();

    // Trigger download in browser / electron
    const blob = new Blob([exportedBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = outputFileName.endsWith('.pdf') ? outputFileName : `${outputFileName}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    return exportedBytes;
  }
}
