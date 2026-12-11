/**
 * Docly PDF Page Manager
 * Real PDF structure manipulation via pdf-lib:
 * Drag-and-drop reordering, rotate 90° CW/CCW, delete, duplicate,
 * insert blank page, split by range, extract pages, and merge external PDFs.
 * All operations are registered with store.pushAction() for full Undo/Redo.
 */

export class PdfPageManager {
  constructor(pdfViewer, store, eventBus, toasts) {
    this.pdfViewer = pdfViewer;
    this.store = store;
    this.eventBus = eventBus;
    this.toasts = toasts;
  }

  async getPdfLibDoc() {
    const doc = this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId);
    if (!doc || !doc.pdfBytes) {
      throw new Error('No active PDF document loaded.');
    }
    const PDFLib = window.PDFLib || (await import('../../vendor/pdf-lib.min.js'));
    const { PDFDocument, degrees } = PDFLib;
    const pdfDoc = await PDFDocument.load(doc.pdfBytes);
    return { doc, pdfDoc, PDFDocument, degrees };
  }

  async saveAndReload(pdfDoc, successMsg = 'Document updated', previousBytes = null) {
    const activeDoc = this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId);
    if (!activeDoc) return;

    const oldBytes = previousBytes || (activeDoc.pdfBytes ? activeDoc.pdfBytes.slice(0) : null);
    const newBytes = await pdfDoc.save();

    activeDoc.pdfBytes = newBytes.slice(0);
    await this.pdfViewer.loadDocument(newBytes.slice(0));

    if (oldBytes) {
      this.store.pushAction({
        description: successMsg,
        undo: async () => {
          activeDoc.pdfBytes = oldBytes.slice(0);
          await this.pdfViewer.loadDocument(oldBytes.slice(0));
          if (this.toasts) this.toasts.show('Undo page operation', 'info');
        },
        redo: async () => {
          activeDoc.pdfBytes = newBytes.slice(0);
          await this.pdfViewer.loadDocument(newBytes.slice(0));
          if (this.toasts) this.toasts.show('Redo page operation', 'info');
        }
      });
    }

    if (this.toasts && successMsg) this.toasts.show(successMsg, 'success');
    this.eventBus.emit('doc:modified', activeDoc);
  }

  getCurrentPageNum() {
    const activePage =
      document.querySelector('.pdf-page-wrapper.active') ||
      document.querySelector('.pdf-page-sheet.active');
    if (activePage) {
      return parseInt(activePage.dataset.pageNum || '1', 10);
    }
    if (this.pdfViewer && this.pdfViewer.visiblePages && this.pdfViewer.visiblePages.size > 0) {
      return Math.min(...Array.from(this.pdfViewer.visiblePages));
    }
    const first = document.querySelector('#pdf-page-1');
    return first ? parseInt(first.dataset.pageNum || '1', 10) : 1;
  }

  /**
   * Reorder page from source index to target index (Drag-and-Drop)
   */
  async reorderPage(fromPageNum, toPageNum) {
    try {
      if (fromPageNum === toPageNum) return;
      const { pdfDoc, doc } = await this.getPdfLibDoc();
      const count = pdfDoc.getPageCount();

      const fromIndex = fromPageNum - 1;
      const toIndex = toPageNum - 1;

      if (fromIndex < 0 || fromIndex >= count || toIndex < 0 || toIndex >= count) {
        throw new Error('Page index out of bounds');
      }

      const prevBytes = doc.pdfBytes.slice(0);
      const [copiedPage] = await pdfDoc.copyPages(pdfDoc, [fromIndex]);
      pdfDoc.removePage(fromIndex);
      pdfDoc.insertPage(toIndex, copiedPage);

      await this.saveAndReload(pdfDoc, `Moved page ${fromPageNum} to ${toPageNum}`, prevBytes);
    } catch (err) {
      console.error('Reorder page error:', err);
      if (this.toasts) this.toasts.show(`Failed to reorder page: ${err.message}`, 'error');
    }
  }

  /**
   * Rotate specified page (or current page) by delta degrees (e.g. +90 or -90)
   */
  async rotatePage(pageNum = null, deltaDegrees = 90) {
    try {
      const { pdfDoc, doc, degrees } = await this.getPdfLibDoc();
      const targetPageNum = pageNum || this.getCurrentPageNum();
      const pageIndex = targetPageNum - 1;
      const pages = pdfDoc.getPages();

      if (!pages[pageIndex]) throw new Error('Page index out of bounds');

      const prevBytes = doc.pdfBytes.slice(0);
      const currentRotation = pages[pageIndex].getRotation().angle;
      const newRotation = (currentRotation + deltaDegrees + 360) % 360;

      const degFn = degrees || window.PDFLib?.degrees || ((a) => ({ type: 'degrees', angle: a }));
      pages[pageIndex].setRotation(degFn(newRotation));

      await this.saveAndReload(pdfDoc, `Rotated page ${targetPageNum} to ${newRotation}°`, prevBytes);
    } catch (err) {
      console.error('Rotate page error:', err);
      if (this.toasts) this.toasts.show(`Failed to rotate page: ${err.message}`, 'error');
    }
  }

  /**
   * Delete specified page (or current page)
   */
  async deletePage(pageNum = null) {
    try {
      const { pdfDoc, doc } = await this.getPdfLibDoc();
      const targetPageNum = pageNum || this.getCurrentPageNum();
      const pageIndex = targetPageNum - 1;
      const count = pdfDoc.getPageCount();

      if (count <= 1) {
        if (this.toasts) this.toasts.show('Cannot delete the only page in document.', 'warning');
        return;
      }

      const prevBytes = doc.pdfBytes.slice(0);
      pdfDoc.removePage(pageIndex);

      await this.saveAndReload(pdfDoc, `Deleted page ${targetPageNum}`, prevBytes);
    } catch (err) {
      console.error('Delete page error:', err);
      if (this.toasts) this.toasts.show(`Failed to delete page: ${err.message}`, 'error');
    }
  }

  /**
   * Duplicate specified page (or current page)
   */
  async duplicatePage(pageNum = null) {
    try {
      const { pdfDoc, doc } = await this.getPdfLibDoc();
      const targetPageNum = pageNum || this.getCurrentPageNum();
      const pageIndex = targetPageNum - 1;

      const prevBytes = doc.pdfBytes.slice(0);
      const [copied] = await pdfDoc.copyPages(pdfDoc, [pageIndex]);
      pdfDoc.insertPage(pageIndex + 1, copied);

      await this.saveAndReload(pdfDoc, `Duplicated page ${targetPageNum}`, prevBytes);
    } catch (err) {
      console.error('Duplicate page error:', err);
      if (this.toasts) this.toasts.show(`Failed to duplicate page: ${err.message}`, 'error');
    }
  }

  /**
   * Insert a blank A4 page at given position (or after current page)
   */
  async insertBlankPage(afterPageNum = null, width = 595.28, height = 841.89) {
    try {
      const { pdfDoc, doc } = await this.getPdfLibDoc();
      const targetPageNum = afterPageNum !== null ? afterPageNum : this.getCurrentPageNum();
      const insertIndex = Math.min(targetPageNum, pdfDoc.getPageCount());

      const prevBytes = doc.pdfBytes.slice(0);
      pdfDoc.insertPage(insertIndex, [width, height]);

      await this.saveAndReload(pdfDoc, `Inserted blank page at position ${insertIndex + 1}`, prevBytes);
    } catch (err) {
      console.error('Insert blank page error:', err);
      if (this.toasts) this.toasts.show(`Failed to insert page: ${err.message}`, 'error');
    }
  }

  /**
   * Split PDF into separate documents by page range string (e.g. "1-2, 3-5")
   */
  async splitByRange(rangeStr) {
    try {
      const { pdfDoc: srcDoc, doc, PDFDocument } = await this.getPdfLibDoc();
      const totalPages = srcDoc.getPageCount();

      // Parse range string (e.g. "1-2, 3-5, 6")
      const parts = rangeStr.split(',').map((s) => s.trim()).filter(Boolean);
      if (parts.length === 0) throw new Error('Invalid range string');

      let splitCount = 0;
      for (const part of parts) {
        let start = 1;
        let end = 1;

        if (part.includes('-')) {
          const segs = part.split('-');
          start = parseInt(segs[0], 10);
          end = parseInt(segs[1], 10);
        } else {
          start = parseInt(part, 10);
          end = start;
        }

        if (isNaN(start) || isNaN(end) || start < 1 || end > totalPages || start > end) {
          continue;
        }

        const newPdf = await PDFDocument.create();
        const pageIndices = [];
        for (let i = start - 1; i <= end - 1; i++) {
          pageIndices.push(i);
        }

        const copied = await newPdf.copyPages(srcDoc, pageIndices);
        copied.forEach((p) => newPdf.addPage(p));

        const bytes = await newPdf.save();
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `split_${part}_${doc.title || 'doc.pdf'}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        splitCount++;
      }

      if (this.toasts) {
        this.toasts.show(`Successfully created ${splitCount} split PDF file(s).`, 'success');
      }
    } catch (err) {
      console.error('Split PDF error:', err);
      if (this.toasts) this.toasts.show(`Failed to split PDF: ${err.message}`, 'error');
    }
  }

  /**
   * Merge external PDF file bytes into current document
   */
  async mergePdfWithBytes(otherBytes, otherName = 'merged.pdf') {
    try {
      const { pdfDoc: currentDoc, doc, PDFDocument } = await this.getPdfLibDoc();
      const otherDoc = await PDFDocument.load(otherBytes);
      const indices = otherDoc.getPageIndices();
      const copiedPages = await currentDoc.copyPages(otherDoc, indices);

      const prevBytes = doc.pdfBytes.slice(0);
      copiedPages.forEach((p) => currentDoc.addPage(p));

      await this.saveAndReload(currentDoc, `Merged ${indices.length} pages from ${otherName}`, prevBytes);
    } catch (err) {
      console.error('Merge PDF error:', err);
      if (this.toasts) this.toasts.show(`Failed to merge PDF: ${err.message}`, 'error');
    }
  }

  /**
   * Extract specified page numbers to a standalone PDF download
   */
  async extractPages(pageNumbers = [1]) {
    try {
      const { pdfDoc: srcDoc, doc, PDFDocument } = await this.getPdfLibDoc();
      const total = srcDoc.getPageCount();

      const newPdf = await PDFDocument.create();
      const validIndices = pageNumbers
        .map((p) => p - 1)
        .filter((idx) => idx >= 0 && idx < total);

      if (validIndices.length === 0) throw new Error('No valid pages to extract');

      const copied = await newPdf.copyPages(srcDoc, validIndices);
      copied.forEach((p) => newPdf.addPage(p));

      const bytes = await newPdf.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `extracted_${pageNumbers.join('_')}_${doc.title || 'doc.pdf'}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      if (this.toasts) {
        this.toasts.show(`Extracted ${validIndices.length} page(s) to download`, 'success');
      }
    } catch (err) {
      console.error('Extract pages error:', err);
      if (this.toasts) this.toasts.show(`Failed to extract pages: ${err.message}`, 'error');
    }
  }
}
