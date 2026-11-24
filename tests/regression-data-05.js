const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const notices=[];d.toasts.show=(text,kind)=>notices.push(kind);window.electronAPI={readFileBytes:async()=>({success:false})};d.eventBus.emit('file:open-recent',{name:'missing.pdf',path:'missing.pdf',type:'pdf'});await Promise.resolve();return {tabs:d.openDocuments.length,notices};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"tabs":0,"notices":["error"]});
  console.log('PASS DATA-05');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
