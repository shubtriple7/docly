const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const p=await PDFLib.PDFDocument.create();p.addPage();const field=p.context.obj({FT:'Sig',T:PDFLib.PDFString.of('approval'),V:{Type:'Sig',ByteRange:[0,1,2,3]}});p.catalog.getOrCreateAcroForm().addField(p.context.register(field));await d.openFileFromBytes('signed.pdf',await p.save());let warnings=0;window.confirm=(message)=>{if(message.includes('signature'))warnings++;return false;};const output=await d.exporter.exportPdf(null,{download:false});return {warnings,downloaded:Boolean(output)};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"warnings":1,"downloaded":false});
  console.log('PASS DATA-07');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
