const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const p=await PDFLib.PDFDocument.create();const page=p.addPage();page.drawText('Serif label',{x:40,y:650,font:await p.embedFont(PDFLib.StandardFonts.TimesRomanBold)});const form=p.getForm().createTextField('name');form.setText('original');form.addToPage(page,{x:40,y:500});await d.openFileFromBytes('form.pdf',await p.save());return {field:document.querySelector('.form-input-text')?.value??null,family:document.querySelector('.text-edit-block')?.dataset.primaryFamily};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"field":"original","family":"Tinos"});
  console.log('PASS REL-05');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
