const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'phase1.5-hardening-tests.js'), 'utf8');
assert.doesNotMatch(source, /diffPct\s*[:=][^;\n]*\b0\.\d+\b/);
console.log('PASS QA-05: no literal pseudo-measurements in the hardening suite.');
