const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const received=[];let finish;const indexed=new Promise(resolve=>{finish=resolve;});d.ai.indexActiveDocument=(pages)=>{received.push(pages[0]?.text);if(received.length===2)finish();};const a=await PDFLib.PDFDocument.create();a.addPage().drawText('Alpha');const b=await PDFLib.PDFDocument.create();b.addPage().drawText('Beta');await d.openFileFromBytes('Alpha.pdf',await a.save());await d.openFileFromBytes('Beta.pdf',await b.save());await Promise.race([indexed,new Promise(resolve=>setTimeout(resolve,2000))]);return received.sort();};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, ["Alpha","Beta"]);
  console.log('PASS AI-02');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
