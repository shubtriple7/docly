const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { VisualRegressionHarness } = require('./visual-regression');

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'docly-visual-'));
  const harness = new VisualRegressionHarness(profile, profile);
  const image = {
    getSize: () => ({ width: 1, height: 1 }),
    toBitmap: () => Buffer.alloc(4),
    toPNG: () => Buffer.alloc(1)
  };
  const result = await harness.compare('missing-baseline', image);
  assert.equal(result.passed, false);
  assert.equal(fs.existsSync(path.join(profile, 'missing-baseline.png')), false);
  console.log('PASS QA-01: absent visual references fail without creating an approved baseline.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
