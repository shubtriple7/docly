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
      pdf.addPage().drawText('Rotate signature');
      const doc = await d.openFileFromBytes('rotate.pdf', await pdf.save());
      d.signatures.placeSignatureOnActivePage(document.createElement('canvas').toDataURL());
      const wrap = document.querySelector('.annot-signature-placed');
      const bounds = wrap.getBoundingClientRect();
      const x = Math.round(bounds.left + bounds.width / 2);
      const y = Math.round(bounds.top + bounds.height / 2);
      const mouse = (type, clientX, clientY) => new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY });
      wrap.querySelector('[data-handle="rot"]').dispatchEvent(mouse('mousedown', x, y - 50));
      window.dispatchEvent(mouse('mousemove', x + 50, y));
      window.dispatchEvent(mouse('mouseup', x + 50, y));
      return { shown: wrap.style.transform, stored: doc.signatures[1][0].rotationDeg };
    })()
  `);
  assert.ok(Math.abs(result.stored - 90) < 1, 'Rotation should match a quarter-turn within pointer rounding');
  assert.equal(result.shown, 'rotate(' + result.stored + 'deg)');
  console.log('PASS: dragging the PDF signature rotation handle updates the page and saved angle.');
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
