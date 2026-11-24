const path = require('node:path');
const { mkdirSync } = require('node:fs');

function diagnosticArtifact(filename = '') {
  const directory = path.join(__dirname, '..', 'dist', 'diagnostics');
  mkdirSync(directory, { recursive: true });
  return path.join(directory, path.basename(filename));
}

module.exports = { diagnosticArtifact };
