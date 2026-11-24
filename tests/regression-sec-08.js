const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { app, session } = require('electron');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'docly-sec-08-'));
app.setPath('userData', profile);
app.whenReady().then(async () => {
  let policy;
  session.defaultSession.webRequest.onBeforeRequest = (callback) => { policy = callback; };
  require('../main.js');
  await Promise.resolve();
  const allowed = (filename) => {
    let cancel = null;
    policy({ url: pathToFileURL(filename).href }, (result) => { cancel = result.cancel; });
    return cancel === false;
  };
  assert.equal(allowed(path.join(__dirname, '..', 'index.html')), true);
  assert.equal(allowed(path.join(profile, 'example.txt')), false);
  console.log('PASS SEC-08: the renderer request policy limits file URLs to application files.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
