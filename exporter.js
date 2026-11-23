// exporter.js — PDF export with edits baked in
// Depends on global PDFLib (pdf-lib)

(function () {
  'use strict';

  /**
   * Parse a CSS color string to { r, g, b } in 0-1 range.
   * Supports '#hex' (3, 4, 6, 8 chars) and 'rgb(r,g,b)' / 'rgba(r,g,b,a)'.
   */
  function parseColor(str) {
    if (!str) return { r: 0, g: 0, b: 0 };
    str = str.trim();

    // Hex: #RGB, #RGBA, #RRGGBB, #RRGGBBAA
    if (str.startsWith('#')) {
      let hex = str.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      }
      const r = parseInt(hex.substring(0, 2), 16) / 255;
      const g = parseInt(hex.substring(2, 4), 16) / 255;
      const b = parseInt(hex.substring(4, 6), 16) / 255;
      return { r, g, b };
    }

    // rgb(r, g, b) or rgba(r, g, b, a)
    const rgbMatch = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/);
    if (rgbMatch) {
      let r = parseFloat(rgbMatch[1]);
      let g = parseFloat(rgbMatch[2]);
      let b = parseFloat(rgbMatch[3]);
      // If values are > 1, they are 0-255 range
      if (r > 1 || g > 1 || b > 1) {
        r /= 255; g /= 255; b /= 255;
      }
      return { r, g, b };
    }

    // Named colors fallback
    const named = {
      white: { r: 1, g: 1, b: 1 },
      black: { r: 0, g: 0, b: 0 },
      red: { r: 1, g: 0, b: 0 },
      yellow: { r: 1, g: 1, b: 0 },
      blue: { r: 0, g: 0, b: 1 },
      green: { r: 0, g: 0.5, b: 0 },
    };
    if (named[str.toLowerCase()]) return named[str.toLowerCase()];

    return { r: 0, g: 0, b: 0 };
  }

  /**
   * Strip non-ASCII characters from a string (fallback for unsupported glyphs).
   */
  function stripNonAscii(text) {
    return text.replace(/[^\x20-\x7E]/g, '');
  }

  /**
   * Safe drawText — retries with stripped text if a glyph encoding error occurs.
   */
  function safeDrawText(page, text, options) {
    try {
      page.drawText(text, options);
    } catch (e) {
      const cleaned = stripNonAscii(text);
      if (cleaned.length > 0) {
        try {
          page.drawText(cleaned, options);
        } catch (_e2) {
          // silently skip if still failing
        }
      }
    }
  }

  /**
   * Pick the right embedded font given family/bold/italic hints.
   */
  function pickFont(fonts, family, bold, italic) {
    if (family && family.toLowerCase().includes('courier')) {
      return fonts.courier;
    }
    if (bold && italic) return fonts.helveticaBold; // no bold-oblique in standard set
    if (bold) return fonts.helveticaBold;
    if (italic) return fonts.helveticaOblique;
    return fonts.helvetica;
  }

  window.PDFExporter = {
    /**
     * Export a PDF with edits baked in.
     * @param {Uint8Array} originalPdfBytes — the original PDF bytes
     * @param {Object} editsData — { pages: { [pageNum]: [ edit, ... ] } }
     * @returns {Promise<Uint8Array>}
     *
     * Edit shapes:
     *   whiteout:   { type, pdfX, pdfY, width, height, color }
     *   highlight:  { type, pdfX, pdfY, width, height, color, opacity }
     *   text_edit:  { type, pdfX, pdfY, width, height, maskBg, newText, fontSize, fontFamily, color, bold, italic }
     *   text_add:   { type, pdfX, pdfY, text, fontSize, fontFamily, color, bold, italic }
     *   sticky:     { type, pdfX, pdfY, width, height, color, title, content }
     *   ink_stroke: { type, color, width, points: [{x,y}, ...] }
     */
    async exportPdf(originalPdfBytes, editsData) {
      const { PDFDocument, StandardFonts, rgb } = PDFLib;

      const pdfDoc = await PDFDocument.load(originalPdfBytes);

      // Embed standard fonts
      const fonts = {
        helvetica: await pdfDoc.embedFont(StandardFonts.Helvetica),
        helveticaBold: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
        helveticaOblique: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
        courier: await pdfDoc.embedFont(StandardFonts.Courier),
      };

      const pages = pdfDoc.getPages();

      if (!editsData || !editsData.pages) {
        return await pdfDoc.save();
      }

      for (const [pageNumStr, edits] of Object.entries(editsData.pages)) {
        const pageIdx = parseInt(pageNumStr, 10) - 1; // 1-based to 0-based
        if (pageIdx < 0 || pageIdx >= pages.length) continue;
        const page = pages[pageIdx];

        for (const edit of edits) {
          switch (edit.type) {

            case 'whiteout': {
              const c = parseColor(edit.color);
              page.drawRectangle({
                x: edit.pdfX,
                y: edit.pdfY,
                width: edit.width,
                height: edit.height,
                color: rgb(c.r, c.g, c.b),
              });
              break;
            }

            case 'highlight': {
              const c = parseColor(edit.color);
              page.drawRectangle({
                x: edit.pdfX,
                y: edit.pdfY,
                width: edit.width,
                height: edit.height,
                color: rgb(c.r, c.g, c.b),
                opacity: edit.opacity != null ? edit.opacity : 0.35,
              });
              break;
            }

            case 'text_edit': {
              // Mask over the original text
              const bg = parseColor(edit.maskBg);
              page.drawRectangle({
                x: edit.pdfX,
                y: edit.pdfY,
                width: edit.width,
                height: edit.height,
                color: rgb(bg.r, bg.g, bg.b),
              });
              // Draw replacement text
              if (edit.newText) {
                const c = parseColor(edit.color);
                const font = pickFont(fonts, edit.fontFamily, edit.bold, edit.italic);
                const fontSize = edit.fontSize || 12;
                // Split by newlines for multi-line edits
                const lines = edit.newText.split('\n');
                let ty = edit.pdfY + edit.height - fontSize - 2;
                for (const line of lines) {
                  safeDrawText(page, line, {
                    x: edit.pdfX + 2,
                    y: ty,
                    size: fontSize,
                    font,
                    color: rgb(c.r, c.g, c.b),
                  });
                  ty -= fontSize + 2;
                }
              }
              break;
            }

            case 'text_add': {
              const c = parseColor(edit.color);
              const font = pickFont(fonts, edit.fontFamily, edit.bold, edit.italic);
              const fontSize = edit.fontSize || 14;
              const lines = (edit.text || '').split('\n');
              let ty = edit.pdfY;
              for (const line of lines) {
                safeDrawText(page, line, {
                  x: edit.pdfX,
                  y: ty,
                  size: fontSize,
                  font,
                  color: rgb(c.r, c.g, c.b),
                });
                ty -= fontSize + 2;
              }
              break;
            }

            case 'sticky': {
              const stickyW = edit.width || 180;
              const stickyH = edit.height || 120;
              const c = parseColor(edit.color || '#fff9b1');

              // Shadow
              page.drawRectangle({
                x: edit.pdfX + 2,
                y: edit.pdfY - 2,
                width: stickyW,
                height: stickyH,
                color: rgb(0.7, 0.7, 0.7),
                opacity: 0.3,
              });

              // Sticky body
              page.drawRectangle({
                x: edit.pdfX,
                y: edit.pdfY,
                width: stickyW,
                height: stickyH,
                color: rgb(c.r, c.g, c.b),
                borderColor: rgb(0.8, 0.75, 0.5),
                borderWidth: 0.5,
              });

              // Title
              if (edit.title) {
                safeDrawText(page, edit.title, {
                  x: edit.pdfX + 6,
                  y: edit.pdfY + stickyH - 16,
                  size: 10,
                  font: fonts.helveticaBold,
                  color: rgb(0.2, 0.2, 0.2),
                });
              }

              // Content
              if (edit.content) {
                const contentLines = edit.content.split('\n');
                let cy = edit.pdfY + stickyH - (edit.title ? 32 : 16);
                for (const cl of contentLines) {
                  safeDrawText(page, cl, {
                    x: edit.pdfX + 6,
                    y: cy,
                    size: 9,
                    font: fonts.helvetica,
                    color: rgb(0.15, 0.15, 0.15),
                  });
                  cy -= 13;
                  if (cy < edit.pdfY + 6) break; // don't overflow
                }
              }
              break;
            }

            case 'ink_stroke': {
              if (!edit.points || edit.points.length < 2) break;
              const c = parseColor(edit.color);
              const lineW = edit.width || 2;
              for (let i = 0; i < edit.points.length - 1; i++) {
                page.drawLine({
                  start: { x: edit.points[i].x, y: edit.points[i].y },
                  end: { x: edit.points[i + 1].x, y: edit.points[i + 1].y },
                  thickness: lineW,
                  color: rgb(c.r, c.g, c.b),
                });
              }
              break;
            }

            default:
              break;
          }
        }
      }

      return await pdfDoc.save();
    }
  };
})();
