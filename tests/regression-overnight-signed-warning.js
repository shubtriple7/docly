const assert = require('node:assert/strict');
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', 'dist', 'test-artifacts');
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'signed-pdf-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const warning = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const pdf = await PDFLib.PDFDocument.create();
      pdf.addPage().drawText('Signature fixture');
      const field = pdf.context.obj({ FT: 'Sig', T: PDFLib.PDFString.of('approval'),
        V: { Type: 'Sig', ByteRange: [0, 1, 2, 3] } });
      pdf.catalog.getOrCreateAcroForm().addField(pdf.context.register(field));
      const notices = [];
      const show = d.toasts.show.bind(d.toasts);
      d.toasts.show = (text, kind, ...args) => {
        if (kind === 'warning') notices.push(text);
        return show(text, kind, ...args);
      };
      await d.openFileFromBytes('signed.pdf', await pdf.save());
      return notices.find((text) => /signatures?.*invalidat/i.test(text));
    })()
  `);
  assert.match(warning ?? '', /signatures?.*invalidat/i);
  console.log('PASS P1-07: a signed PDF warns about signature invalidation on opening.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
