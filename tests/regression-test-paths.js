const assert = require('node:assert/strict');
const { readdirSync, readFileSync } = require('node:fs');
const path = require('node:path');

const absoluteProfile = /[a-z]:[\\/]+(?:users|documents and settings)[\\/]/i;
const violations = readdirSync(__dirname)
  .filter((name) => name.endsWith('.js'))
  .filter((name) => absoluteProfile.test(readFileSync(path.join(__dirname, name), 'utf8')));
assert.deepEqual(violations, []);
console.log('PASS P0: test and diagnostic sources do not refer to an absolute Windows profile.');
