const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const electron = require('electron');

const root = path.join(__dirname, '..');
const testDir = __dirname;
const acceptance = [
  'run-all-tests.js', 'phase1-tests.js', 'phase1.5-hardening-tests.js',
  'phase2-tests.js', 'phase2.5-hardening-tests.js', 'phase3-tests.js',
  'phase3.5-hardening-tests.js', 'phase4-tests.js', 'phase5-tests.js',
  'hidpi-tests.js', 'contract-tests.js', 'open-and-drag-drop-tests.js', 'ribbon-actions-tests.js'
];
const nodeTests = new Set(['regression-ai-01.js', 'regression-qa-01.js', 'regression-qa-05.js', 'regression-sec-04.js', 'regression-sec-07.js', 'regression-test-paths.js']);
const regression = fs.readdirSync(testDir).filter((name) => /^regression-.*\.js$/.test(name) && !['regression-rel-04.js', 'regression-rel-07.js'].includes(name));
const all = [...acceptance, ...regression];

async function main() {
  const selected = process.argv.slice(2);
  if (selected[0] === '--list') {
    console.log(all.join('\n'));
    return;
  }
  const entries = selected.length ? selected : all;
  if (entries.some((name) => !all.includes(name))) throw new Error('Unknown suite name');
  const artifactRoot = path.join(root, 'dist', 'test-artifacts');
  fs.mkdirSync(artifactRoot, { recursive: true });
  const artifacts = fs.mkdtempSync(path.join(artifactRoot, 'suite-'));
  const server = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: { ...process.env, DOCLY_WEB_PORT: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
    windowsHide: true
  });
  try {
    const origin = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Test server did not start')), 10000);
      server.on('error', reject);
      server.on('exit', (code) => reject(new Error('Test server exited: ' + code)));
      server.stdout.on('data', (data) => {
        const match = String(data).match(/http:\/\/127\.0\.0\.1:\d+/);
        if (match) {
          clearTimeout(timer);
          resolve(match[0]);
        }
      });
    });
    const failures = [];
    for (const entry of entries) {
      const profileDir = path.join(artifacts, entry.replace(/\.js$/, ''));
      const useNode = nodeTests.has(entry);
      const args = [path.join(testDir, entry)];
      if (!useNode) {
        args.push(
          '--user-data-dir=' + profileDir,
          '--disable-backgrounding-occluded-windows',
          '--disable-background-timer-throttling',
          '--disable-renderer-backgrounding'
        );
      }
      console.log('\n=== ' + entry + ' ===');
      const result = spawnSync(useNode ? process.execPath : electron, args, {
        cwd: root,
        env: { ...process.env, DOCLY_TEST_ORIGIN: origin, DOCLY_TEST_ARTIFACTS: artifacts, TEMP: artifacts, TMP: artifacts, TMPDIR: artifacts },
        stdio: 'inherit',
        timeout: entry === 'hidpi-tests.js' ? 240000 : 90000,
        windowsHide: true
      });
      if (result.status !== 0) failures.push(entry + ' (' + (result.error?.code || result.status) + ')');
    }
    console.log('\nSuite results: ' + (entries.length - failures.length) + '/' + entries.length + ' passed.');
    if (failures.length) console.error('Failures: ' + failures.join(', '));
    console.log('Profiles and artifacts: ' + artifacts);
    process.exitCode = failures.length ? 1 : 0;
  } finally {
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
