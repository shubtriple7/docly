/**
 * Docly PDF Exporter
 * Shared renderEditedRun implementation used for on-screen WYSIWYG masks and pdf-lib export.
 */

export function renderEditedRun({
  ctx = null,
  page = null,
  text,
  font,
  size,
  color,
  bg,
  x,
  y,
  width,
  height
}) {
  // 1. Canvas / Preview rendering
  if (ctx) {
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(x, y - height, width, height);
    }
    if (color) ctx.fillStyle = color;
    if (font) ctx.font = font;
    ctx.fillText(text, x, y);
    return;
  }

  // 2. pdf-lib export rendering
  if (page) {
    const parseHex = (hex) => {
      const clean = (hex || '#000000').replace('#', '');
      return {
        r: parseInt(clean.slice(0, 2), 16) / 255 || 0,
        g: parseInt(clean.slice(2, 4), 16) / 255 || 0,
        b: parseInt(clean.slice(4, 6), 16) / 255 || 0
      };
    };

    if (bg) {
      const bgRgb = parseHex(bg);
      page.drawRectangle({
        x,
        y: y - 2,
        width,
        height,
        color: window.PDFLib.rgb(bgRgb.r, bgRgb.g, bgRgb.b)
      });
    }

    const textRgb = parseHex(color);
    page.drawText(text, {
      x,
      y,
      size,
      font: font || undefined,
      color: window.PDFLib.rgb(textRgb.r, textRgb.g, textRgb.b)
    });
  }
}

export class PdfExporter {
  constructor(store, eventBus) {
    this.store = store;
    this.eventBus = eventBus;
  }

  async exportDocument(pdfBytes, editsMap, outputFileName = 'exported_document.pdf') {
    if (!window.PDFLib) {
      throw new Error('PDF-lib is not available.');
    }

    const { PDFDocument, StandardFonts } = window.PDFLib;
    const pdfDoc = await PDFDocument.load(pdfBytes);
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);
    const courier = await pdfDoc.embedFont(StandardFonts.Courier);

    const pages = pdfDoc.getPages();

    // Apply all edits per page
    if (editsMap) {
      Object.keys(editsMap).forEach((pageNumStr) => {
        const pageIdx = parseInt(pageNumStr, 10) - 1;
        if (pageIdx < 0 || pageIdx >= pages.length) return;
        const page = pages[pageIdx];

        const pageEdits = editsMap[pageNumStr] || [];
        pageEdits.forEach((edit) => {
          let font = helvetica;
          if (edit.bold) font = helveticaBold;
          if (edit.fontFamily && edit.fontFamily.toLowerCase().includes('times')) font = timesRoman;
          if (edit.fontFamily && edit.fontFamily.toLowerCase().includes('mono')) font = courier;

          renderEditedRun({
            page,
            text: edit.newText || edit.text,
            font,
            size: edit.pdfFontSize || edit.fontSize || 12,
            color: edit.color,
            bg: edit.maskBg,
            x: edit.pdfX,
            y: edit.pdfY,
            width: edit.width,
            height: edit.height
          });
        });
      });
    }

    const savedBytes = await pdfDoc.save();
    this.downloadBlob(savedBytes, outputFileName, 'application/pdf');
    return savedBytes;
  }

  downloadBlob(bytes, filename, mimeType) {
    const blob = new Blob([bytes], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }
}
