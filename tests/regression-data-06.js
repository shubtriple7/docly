const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const p=await PDFLib.PDFDocument.create();const page=p.addPage();const name=p.getForm().createTextField('name');name.setText('original');name.addToPage(page);await d.openFileFromBytes('form.pdf',await p.save());d.getActiveDocument().formData={};const result=await d.exporter.exportPdf(null,{download:false});const out=await PDFLib.PDFDocument.load(result);const field=out.getForm().getFields().find(x=>x.getName()==='name');return {fields:out.getForm().getFields().length,value:field?.getText()||null};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"fields":1,"value":"original"});
  console.log('PASS DATA-06');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
