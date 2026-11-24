/**
 * Docly PDF Page Manager
 * Real PDF structure manipulation via pdf-lib:
 * Rotate page left/right, delete, duplicate, move, insert blank, extract, and merge.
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
    const { PDFDocument } = window.PDFLib || await import('../../vendor/pdf-lib.min.js');
    const pdfDoc = await PDFDocument.load(doc.pdfBytes);
    return { doc, pdfDoc, PDFDocument };
  }

  async saveAndReload(pdfDoc, successMsg = 'Document updated') {
    const bytes = await pdfDoc.save();
    const activeDoc = this.store.getState().documents.find((d) => d.id === this.store.getState().activeDocId);
    if (activeDoc) {
      activeDoc.pdfBytes = bytes.slice(0);
      await this.pdfViewer.loadDocument(bytes.slice(0));
      if (this.toasts) this.toasts.show(successMsg, 'success');
      this.eventBus.emit('doc:modified', activeDoc);
    }
  }

  getCurrentPageNum() {
    const activePage = document.querySelector('.pdf-page-wrapper.active') ||
      document.querySelector('#pdf-page-1');
    return activePage ? parseInt(activePage.dataset.pageNum || '1', 10) : 1;
  }

  async rotateCurrentPage(deltaDegrees = 90) {
    try {
      const { pdfDoc, PDFDocument } = await this.getPdfLibDoc();
      const pageIndex = this.getCurrentPageNum() - 1;
      const pages = pdfDoc.getPages();
      if (!pages[pageIndex]) throw new Error('Page index out of bounds');

      const currentRotation = pages[pageIndex].getRotation().angle;
      const newRotation = (currentRotation + deltaDegrees + 360) % 360;
      pages[pageIndex].setRotation(PDFDocument ? PDFDocument.degrees(newRotation) : { type: 'degrees', angle: newRotation });

      await this.saveAndReload(pdfDoc, `Rotated page ${pageIndex + 1} to ${newRotation}°`);
    } catch (err) {
      console.error('Rotate page error:', err);
      if (this.toasts) this.toasts.show(`Failed to rotate page: ${err.message}`, 'error');
    }
  }

  async deleteCurrentPage() {
    try {
      const { pdfDoc } = await this.getPdfLibDoc();
      const pageIndex = this.getCurrentPageNum() - 1;
      const count = pdfDoc.getPageCount();
      if (count <= 1) {
        if (this.toasts) this.toasts.show('Cannot delete the only page in the document.', 'warning');
        return;
      }

      pdfDoc.removePage(pageIndex);
      await this.saveAndReload(pdfDoc, `Deleted page ${pageIndex + 1}`);
    } catch (err) {
      console.error('Delete page error:', err);
      if (this.toasts) this.toasts.show(`Failed to delete page: ${err.message}`, 'error');
    }
  }

  async duplicateCurrentPage() {
    try {
      const { pdfDoc } = await this.getPdfLibDoc();
      const pageIndex = this.getCurrentPageNum() - 1;
      const [copied] = await pdfDoc.copyPages(pdfDoc, [pageIndex]);
      pdfDoc.insertPage(pageIndex + 1, copied);

      await this.saveAndReload(pdfDoc, `Duplicated page ${pageIndex + 1}`);
    } catch (err) {
      console.error('Duplicate page error:', err);
      if (this.toasts) this.toasts.show(`Failed to duplicate page: ${err.message}`, 'error');
    }
  }

  async insertBlankPage(width = 595.28, height = 841.89) {
    try {
      const { pdfDoc } = await this.getPdfLibDoc();
      const pageIndex = this.getCurrentPageNum();
      pdfDoc.insertPage(pageIndex, [width, height]);

      await this.saveAndReload(pdfDoc, `Inserted blank page at position ${pageIndex + 1}`);
    } catch (err) {
      console.error('Insert blank page error:', err);
      if (this.toasts) this.toasts.show(`Failed to insert page: ${err.message}`, 'error');
    }
  }

  async moveCurrentPage(direction = 'down') {
    try {
      const { pdfDoc } = await this.getPdfLibDoc();
      const pageIndex = this.getCurrentPageNum() - 1;
      const count = pdfDoc.getPageCount();
      const targetIndex = direction === 'up' ? pageIndex - 1 : pageIndex + 1;

      if (targetIndex < 0 || targetIndex >= count) {
        if (this.toasts) this.toasts.show(`Page cannot be moved further ${direction}.`, 'info');
        return;
      }

      const [copied] = await pdfDoc.copyPages(pdfDoc, [pageIndex]);
      pdfDoc.removePage(pageIndex);
      pdfDoc.insertPage(targetIndex, copied);

      await this.saveAndReload(pdfDoc, `Moved page to position ${targetIndex + 1}`);
    } catch (err) {
      console.error('Move page error:', err);
      if (this.toasts) this.toasts.show(`Failed to move page: ${err.message}`, 'error');
    }
  }

  async extractCurrentPage() {
    try {
      const { doc, pdfDoc: srcDoc } = await this.getPdfLibDoc();
      const { PDFDocument } = window.PDFLib || await import('../../vendor/pdf-lib.min.js');
      const pageIndex = this.getCurrentPageNum() - 1;

      const newPdf = await PDFDocument.create();
      const [copied] = await newPdf.copyPages(srcDoc, [pageIndex]);
      newPdf.addPage(copied);

      const bytes = await newPdf.save();
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `extracted_page_${pageIndex + 1}_${doc.title}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      if (this.toasts) this.toasts.show(`Extracted page ${pageIndex + 1} to download`, 'success');
    } catch (err) {
      console.error('Extract page error:', err);
      if (this.toasts) this.toasts.show(`Failed to extract page: ${err.message}`, 'error');
    }
  }

  async mergePdfWithBytes(otherBytes, otherName = 'merged.pdf') {
    try {
      const { pdfDoc: currentDoc } = await this.getPdfLibDoc();
      const { PDFDocument } = window.PDFLib || await import('../../vendor/pdf-lib.min.js');
      const otherDoc = await PDFDocument.load(otherBytes);
      const indices = otherDoc.getPageIndices();
      const copiedPages = await currentDoc.copyPages(otherDoc, indices);

      copiedPages.forEach((p) => currentDoc.addPage(p));
      await this.saveAndReload(currentDoc, `Merged ${indices.length} pages from ${otherName}`);
    } catch (err) {
      console.error('Merge PDF error:', err);
      if (this.toasts) this.toasts.show(`Failed to merge PDF: ${err.message}`, 'error');
    }
  }
}
