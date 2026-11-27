const assert = require('node:assert/strict');
const path = require('node:path');
const { readdirSync, readFileSync } = require('node:fs');
const { argv } = require('node:process');
const { extractFile } = require('@electron/asar');

const root = path.join(__dirname, '..');
const archive = argv[2] || path.join(root, 'dist', 'win-unpacked', 'resources', 'app.asar');
const required = ['assets/docly_icon.png'];
for (const directory of ['assets/fonts', 'assets/tesseract']) {
  for (const name of readdirSync(path.join(root, directory))) {
    required.push(directory + '/' + name);
  }
}

for (const entry of required) {
  assert.deepEqual(extractFile(archive, path.normalize(entry)), readFileSync(path.join(root, entry)), entry);
}
console.log('PASS REL-04: verified ' + required.length + ' packaged runtime assets.');
