const assert = require('node:assert/strict');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const d = window.docly;
      const pdf = await PDFLib.PDFDocument.create();
      pdf.addPage().drawText('Signature recovery fixture', { x: 30, y: 700 });
      const doc = await d.openFileFromBytes('signature.pdf', await pdf.save());
      const canvas = document.createElement('canvas');
      canvas.getContext('2d').fillRect(0, 0, 20, 10);
      const signature = canvas.toDataURL();
      d.signatures.placeSignatureOnActivePage(signature, 120, 180, 140, 45, 15);
      const snapshot = JSON.parse(JSON.stringify(d.sessionManager.getSessionSnapshot()));
      d.tabManager.closeDocument(doc.id);
      await d.sessionManager.restoreSession(snapshot);
      const rendered = document.querySelector('#pdf-page-1 .annot-signature-placed');
      const restored = d.getActiveDocument();
      return {
        count: restored?.signatures?.[1]?.length ?? 0,
        sameImage: rendered?.querySelector('img')?.src === signature,
        left: rendered?.style.left ?? '',
        rotation: rendered?.style.transform ?? '',
        modified: Boolean(restored?.isModified)
      };
    })()
  `);
  assert.deepEqual(result, { count: 1, sameImage: true, left: '120px', rotation: 'rotate(15deg)', modified: true });
  console.log('PASS: a placed PDF signature restores its image, geometry and modified state.');
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
