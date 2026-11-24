const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-link-test-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const fixture = await PDFLib.PDFDocument.create();
      fixture.addPage().drawText('Link annotation fixture');
      const doc = await d.openFileFromBytes('links.pdf', await fixture.save());
      d.annotations.addLink('unsupported:fixture');
      d.annotations.addLink('https://example.invalid/docs');
      const { PDFDocument, PDFName } = PDFLib;
      const urls = [...document.querySelectorAll('.annot-link')].map((link) => link.href);
      const records = doc.pdfAnnotations?.length ?? 0;
      doc.pdfAnnotations.push({ type: 'link', pageNum: 1, url: 'unsupported:imported', pdfX: 10, pdfY: 10 });
      const exported = await PDFDocument.load(await d.exporter.exportPdf(null, { download: false }));
      const list = exported.getPage(0).node.Annots();
      const exportedUrls = list ? list.asArray().map((ref) => {
        const annotation = exported.context.lookup(ref);
        const action = annotation.lookup(PDFName.of('A'));
        return action?.lookup(PDFName.of('URI'))?.decodeText();
      }).filter(Boolean) : [];
      return { urls, records, exportedUrls };
    })()
  `);
  assert.deepEqual(result, { urls: ['https://example.invalid/docs'], records: 1, exportedUrls: ['https://example.invalid/docs'] });
  console.log('PASS P0-SEC-01: only ordinary web links become PDF link annotations.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
