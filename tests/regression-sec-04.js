const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
let host;
vm.runInNewContext(source, {
  __dirname: root, process, console,
  require(name) {
    if (name === 'http' || name === 'node:http') return { createServer: () => ({
      listen(_port, address) { host = address; }
    }) };
    return require(name);
  }
});
assert.equal(host, '127.0.0.1');
console.log('PASS SEC-04: the development HTTP server listens on IPv4 loopback.');
