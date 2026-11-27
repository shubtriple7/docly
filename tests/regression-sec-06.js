const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const d=window.docly;const orig=d.ai.ollama.baseUrl;try{d.ai.ollama.setBaseUrl('https://example.invalid');}catch{}const accepted=d.ai.ollama.baseUrl!==orig;return {accepted,csp:!!document.querySelector('meta[http-equiv="Content-Security-Policy"]')};};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, {"accepted":false,"csp":true});
  console.log('PASS SEC-06');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
