const assert = require('node:assert/strict');
const path = require('node:path');
const { listPackage } = require('@electron/asar');
const archive = process.argv[2] || path.join(__dirname, '..', 'dist', 'win-unpacked', 'resources', 'app.asar');
const entries = listPackage(archive).map((entry) => entry.replaceAll('\\', '/'));
assert.equal(entries.some((entry) => /^\/(dist|tests|tools)(\/|$)/.test(entry)), false);
assert.ok(entries.includes('/main.js') && entries.includes('/index.html'));
console.log('PASS REL-07: package excludes prior builds and test files.');
