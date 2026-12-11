/**
 * Docly PDF Exporter
 * WYSIWYG export using pdf-lib + fontkit to embed matched bundled TTF fonts,
 * flatten filled AcroForms, bake placed signatures, and ensure on-screen and exported PDF match.
 */

import { renderEditedRun } from './shared-render.js';
import { normalizePdfLink } from '../pdf-editor/pdf-link.js';

export { renderEditedRun };

export function hasDigitalSignature(pdfDoc) {
  const { PDFName, PDFSignature } = window.PDFLib;
  const signatureValue = PDFName.of('V');
  return pdfDoc.catalog.has(PDFName.of('Perms')) || pdfDoc.getForm().getFields().some((field) =>
    field instanceof PDFSignature && field.acroField.dict.has(signatureValue)
  );
}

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

  async exportPdf(outputFileName = null, options = {}) {
    const activeDoc = this.store.getState().documents.find(
      (d) => d.id === this.store.getState().activeDocId
    );
    if (!activeDoc || !activeDoc.pdfBytes) {
      throw new Error('No active PDF document loaded to export.');
    }
    if (activeDoc.sourceEncrypted) throw new Error('Encrypted PDFs can be opened but cannot be saved or exported.');
    if (options.preserveOriginal &&
        !Object.values(activeDoc.edits || {}).some((edits) => edits?.length) &&
        !Object.values(activeDoc.signatures || {}).some((signatures) => signatures?.length) &&
        !Object.keys(activeDoc.formData || {}).length &&
        !activeDoc.highlights?.length &&
        !activeDoc.pdfAnnotations?.length &&
        !activeDoc.inkStrokes?.length) {
      return activeDoc.pdfBytes;
    }
    const name = outputFileName || activeDoc.title || 'exported_document.pdf';
    return this.exportDocument(activeDoc.pdfBytes, activeDoc.edits || {}, name, options);
  }

  async exportDocument(pdfBytes, editsMap, outputFileName = 'edited_document.pdf', options = {}) {
    const PDFLib = window.PDFLib;
    if (!PDFLib) {
      throw new Error('pdf-lib is not available in window.');
    }

    const { PDFDocument, StandardFonts, degrees } = PDFLib;
    let pdfDoc;
    try {
      pdfDoc = await PDFDocument.load(pdfBytes);
    } catch (error) {
      if (error instanceof PDFLib.EncryptedPDFError) {
        throw new Error('Encrypted PDFs can be opened but cannot be saved or exported.');
      }
      throw error;
    }
    if (!options.forPrint && hasDigitalSignature(pdfDoc) && !window.confirm('Saving a new copy will invalidate existing digital signatures. Continue?')) {
      return null;
    }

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

    // 1. Apply All Text Edits per Page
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

    // 2. Bake Placed Signatures into Output PDF
    const activeDoc = this.store
      ? this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId)
      : null;

    if (activeDoc && activeDoc.signatures) {
      for (const pageNumStr of Object.keys(activeDoc.signatures)) {
        const pageIdx = parseInt(pageNumStr, 10) - 1;
        if (pageIdx < 0 || pageIdx >= pages.length) continue;
        const page = pages[pageIdx];

        const sigs = activeDoc.signatures[pageNumStr] || [];
        for (const sig of sigs) {
          try {
            if (!sig.dataUrl) continue;
            const base64Data = sig.dataUrl.split(',')[1];
            if (!base64Data) continue;
            
            const raw = atob(base64Data);
            const pngBytes = new Uint8Array(raw.length);
            for (let i = 0; i < raw.length; i++) {
              pngBytes[i] = raw.charCodeAt(i);
            }

            const pngImage = await pdfDoc.embedPng(pngBytes);
            page.drawImage(pngImage, {
              x: sig.pdfX !== undefined ? sig.pdfX : 100,
              y: sig.pdfY !== undefined ? sig.pdfY : 100,
              width: sig.pdfWidth !== undefined ? sig.pdfWidth : 150,
              height: sig.pdfHeight !== undefined ? sig.pdfHeight : 50,
              rotate: sig.rotationDeg ? degrees(sig.rotationDeg) : undefined
            });
          } catch (sigErr) {
            console.warn('Failed embedding signature onto page:', sigErr);
          }
        }
      }
    }

    // 3. Fill and Flatten AcroForm Fields
    const formData = activeDoc?.formData || {};
    if (Object.keys(formData).length || options.flattenForms === true) {
      try {
        const form = pdfDoc.getForm();
        if (form) {
          const fields = form.getFields();
          fields.forEach((field) => {
            const name = field.getName();
            if (Object.hasOwn(formData, name)) {
              const val = formData[name];
              const cName = field.constructor ? field.constructor.name : '';
              try {
                if (cName.includes('PDFTextField') || typeof field.setText === 'function') {
                  field.setText(String(val || ''));
                } else if (cName.includes('PDFCheckBox') || typeof field.check === 'function') {
                  if (val) field.check();
                  else field.uncheck();
                } else if (cName.includes('PDFDropdown') || typeof field.select === 'function') {
                  field.select(String(val));
                } else if (cName.includes('PDFRadioGroup') || typeof field.select === 'function') {
                  if (val) field.select(String(val));
                }
              } catch (fErr) {
                console.warn(`Could not set form field ${name}:`, fErr);
              }
            }
          });

          // Bake values permanently into appearance streams with embedded Unicode font
          try {
            const fontBytes = await this.loadFontBytes('./assets/fonts/Tinos-Regular.ttf');
            if (fontBytes) {
              const fontkit = window.fontkit || (await import('../../vendor/fontkit.min.js'));
              if (fontkit) pdfDoc.registerFontkit(fontkit);
              const unicodeFont = await pdfDoc.embedFont(fontBytes);
              form.updateFieldAppearances(unicodeFont);
            } else {
              form.updateFieldAppearances();
            }
          } catch {
            try {
              form.updateFieldAppearances();
            } catch {}
          }
          if (options.flattenForms === true) {
            form.flatten({ updateFieldAppearances: false });
            for (const page of pages) {
              const annotations = page.node.Annots();
              for (let index = (annotations?.size() || 0) - 1; index >= 0; index--) {
                if (!pdfDoc.context.lookup(annotations.get(index))) annotations.remove(index);
              }
            }
          }
        }
      } catch (formErr) {
        console.warn('Form flattening warning:', formErr);
      }
    }

    // 4. Export Study Highlights onto Pages (Real ISO 32000-1 /Highlight annotations or flattened)
    if (activeDoc && Array.isArray(activeDoc.highlights) && activeDoc.highlights.length > 0) {
      const { rgb, PDFName, PDFString } = PDFLib;
      const shouldFlatten = (typeof options !== 'undefined' && options && options.flattenAnnotations === true);

      function hexToRgb(hex) {
        let c = (hex || '#ffeb3b').replace('#', '');
        if (c.length === 3) c = c.split('').map((x) => x + x).join('');
        const num = parseInt(c, 16);
        return {
          r: ((num >> 16) & 255) / 255,
          g: ((num >> 8) & 255) / 255,
          b: (num & 255) / 255
        };
      }

      for (const hl of activeDoc.highlights) {
        const pageIdx = parseInt(hl.pageNum, 10) - 1;
        if (pageIdx < 0 || pageIdx >= pages.length) continue;
        const page = pages[pageIdx];
        const color = hexToRgb(hl.color || '#ffeb3b');

        if (shouldFlatten) {
          try {
            page.drawRectangle({
              x: hl.pdfX,
              y: hl.pdfY,
              width: hl.pdfWidth,
              height: hl.pdfHeight,
              color: rgb(color.r, color.g, color.b),
              opacity: 0.38
            });
          } catch (hlErr) {
            console.warn('Error drawing flattened highlight on exported page:', hlErr);
          }
        } else {
          try {
            const llx = Number(hl.pdfX);
            const lly = Number(hl.pdfY);
            const urx = Number(hl.pdfX + hl.pdfWidth);
            const ury = Number(hl.pdfY + hl.pdfHeight);
            const quadPoints = [llx, ury, urx, ury, llx, lly, urx, lly];

            const annotDict = pdfDoc.context.obj({
              Type: 'Annot',
              Subtype: 'Highlight',
              Rect: [llx, lly, urx, ury],
              QuadPoints: quadPoints,
              C: [color.r, color.g, color.b],
              CA: 0.4,
              Contents: PDFString.of(hl.note || hl.text || ''),
              T: PDFString.of(hl.tag || 'Highlight'),
              F: 4
            });

            const annotRef = pdfDoc.context.register(annotDict);
            let annots = page.node.Annots();
            if (!annots) {
              annots = pdfDoc.context.obj([]);
              page.node.set(PDFName.of('Annots'), annots);
            }
            annots.push(annotRef);
          } catch (annotErr) {
            console.warn('Error creating /Highlight annotation on exported page:', annotErr);
          }
        }
      }
    }

    // 5. Export Inserted Annotations (Shapes, Images, Links, Notes) & Ink Strokes
    if (activeDoc && Array.isArray(activeDoc.pdfAnnotations) && activeDoc.pdfAnnotations.length > 0) {
      const { rgb, PDFName, PDFString } = PDFLib;
      for (const annot of activeDoc.pdfAnnotations) {
        const page = pages[(annot.pageNum || 1) - 1];
        if (!page) continue;
        try {
          if (annot.type === 'shape') {
            if (annot.shapeType === 'ellipse') {
              page.drawEllipse({
                x: annot.pdfX + annot.pdfWidth / 2,
                y: annot.pdfY + annot.pdfHeight / 2,
                xScale: annot.pdfWidth / 2,
                yScale: annot.pdfHeight / 2,
                borderColor: rgb(0, 0.47, 0.83),
                borderWidth: 2,
                color: rgb(0, 0.47, 0.83),
                opacity: 0.15
              });
            } else {
              page.drawRectangle({
                x: annot.pdfX,
                y: annot.pdfY,
                width: annot.pdfWidth,
                height: annot.pdfHeight,
                borderColor: rgb(0, 0.47, 0.83),
                borderWidth: 2,
                color: rgb(0, 0.47, 0.83),
                opacity: annot.shapeType === 'line' ? 0.9 : 0.15
              });
            }
          } else if (annot.type === 'image' && annot.dataUrl) {
            const base64Data = annot.dataUrl.split(',')[1];
            if (base64Data) {
              const raw = atob(base64Data);
              const imgBytes = new Uint8Array(raw.length);
              for (let i = 0; i < raw.length; i++) imgBytes[i] = raw.charCodeAt(i);
              const embedded = annot.dataUrl.includes('image/jpeg') || annot.dataUrl.includes('image/jpg')
                ? await pdfDoc.embedJpg(imgBytes)
                : await pdfDoc.embedPng(imgBytes);
              page.drawImage(embedded, {
                x: annot.pdfX,
                y: annot.pdfY,
                width: annot.pdfWidth,
                height: annot.pdfHeight
              });
            }
          } else if (annot.type === 'link') {
            const url = normalizePdfLink(annot.url);
            if (!url) continue;
            const linkDict = pdfDoc.context.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [annot.pdfX, annot.pdfY, annot.pdfX + (annot.pdfWidth || 120), annot.pdfY + (annot.pdfHeight || 20)],
              Border: [0, 0, 1],
              C: [0, 0.47, 0.83],
              A: pdfDoc.context.obj({ Type: 'Action', S: 'URI', URI: PDFString.of(url) })
            });
            const ref = pdfDoc.context.register(linkDict);
            let annots = page.node.Annots();
            if (!annots) {
              annots = pdfDoc.context.obj([]);
              page.node.set(PDFName.of('Annots'), annots);
            }
            annots.push(ref);
            page.drawText(url, { x: annot.pdfX + 2, y: annot.pdfY + 5, size: 10, font: stdHelvetica, color: rgb(0, 0.47, 0.83) });
          } else if (annot.type === 'note' && annot.text) {
            const noteDict = pdfDoc.context.obj({
              Type: 'Annot',
              Subtype: 'Text',
              Rect: [annot.pdfX, annot.pdfY, annot.pdfX + 24, annot.pdfY + 24],
              Contents: PDFString.of(annot.text),
              C: [0.98, 0.75, 0.18],
              Open: false
            });
            const ref = pdfDoc.context.register(noteDict);
            let annots = page.node.Annots();
            if (!annots) {
              annots = pdfDoc.context.obj([]);
              page.node.set(PDFName.of('Annots'), annots);
            }
            annots.push(ref);
          }
        } catch (annotErr) {
          console.warn('Error exporting PDF annotation:', annotErr);
        }
      }
    }

    if (activeDoc && Array.isArray(activeDoc.inkStrokes) && activeDoc.inkStrokes.length > 0) {
      const { rgb } = PDFLib;
      for (const stroke of activeDoc.inkStrokes) {
        const page = pages[(stroke.pageNum || 1) - 1];
        if (!page || !stroke.points || stroke.points.length < 2) continue;
        for (let i = 1; i < stroke.points.length; i++) {
          page.drawLine({
            start: stroke.points[i - 1],
            end: stroke.points[i],
            thickness: stroke.width || 2,
            color: rgb(0.83, 0.18, 0.18)
          });
        }
      }
    }

    const exportedBytes = await pdfDoc.save();
    if (options.download === false) return exportedBytes;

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
