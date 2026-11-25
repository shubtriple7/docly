const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, session } = require('electron');

const root = path.join(__dirname, '..');
const scratch = path.join(root, 'dist', 'overnight');
fs.mkdirSync(scratch, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(scratch, 'network-policy-')));
app.commandLine.appendSwitch('disable-background-networking');

app.whenReady().then(async () => {
  let policy;
  session.defaultSession.webRequest.onBeforeRequest = (handler) => {
    policy = handler;
  };
  require('../main.js');
  await Promise.resolve();
  assert.equal(typeof policy, 'function');
  const decisions = [
    ['http://127.0.0.1:11434/api/tags', true],
    ['http://localhost:11434/api/tags', true],
    ['https://network-policy-check.invalid/', false],
    ['http://network-policy-check.invalid/', false],
    ['http://192.0.2.1/', false],
    ['https://127.0.0.1:11434/api/tags', false]
  ];
  for (const [url, allowed] of decisions) {
    let canceled;
    policy({ url }, (result) => { canceled = result.cancel; });
    assert.equal(canceled, !allowed, url);
  }
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const csp = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/i)?.[1];
  assert.ok(csp);
  const directives = Object.fromEntries(csp.split(';').map((entry) => {
    const [directive, ...sources] = entry.trim().split(/\s+/);
    return [directive, sources];
  }));
  assert.deepEqual(directives['connect-src'], ["'self'", 'http://127.0.0.1:*', 'http://localhost:*']);
  assert.deepEqual(directives['object-src'], ["'none'"]);
  assert.deepEqual(directives['base-uri'], ["'none'"]);
  assert.ok(!directives['script-src'].includes("'unsafe-inline'"));
  assert.ok(!directives['script-src'].includes("'unsafe-eval'"));
  console.log('PASS release isolation: six production request-policy decisions and five CSP expectations.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
