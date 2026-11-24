const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){
 const d=window.docly, p=await PDFLib.PDFDocument.create();
 p.addPage().drawText('Save fixture');
 await d.openFileFromBytes('save fixture.pdf',await p.save());
 let bytes, dialogs=0, messages=[];
 window.electronAPI={saveFileDialog:async()=>{dialogs++;return 'selected.pdf';},saveFileBytes:async(_path,data)=>{bytes=data;return {success:true};}};
 d.toasts.show=(text,kind)=>messages.push([text,kind]);
 await d.commands.get('file.save').run();
 return {dialogs,pages:bytes?(await PDFLib.PDFDocument.load(bytes)).getPageCount():0, success:messages.some(([,kind])=>kind==='success')};
};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"dialogs":1,"pages":1,"success":true});
  console.log('PASS DATA-01');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
