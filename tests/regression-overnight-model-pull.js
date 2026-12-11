const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-pull-test-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const ai = window.docly.ai;
      const selected = ai.activeModel;
      const initial = [...ai.availableModels];
      const notices = [];
      const model = 'release-fixture';
      const fetchOriginal = window.fetch;
      window.fetch = async (url, options) => {
        if (new URL(url).pathname === '/api/pull' && options.method === 'POST') {
          return new Response('Model service unavailable', { status: 503 });
        }
        return fetchOriginal(url, options);
      };
      try {
        const outcome = await ai.pullModel(model, (progress) => notices.push(progress.status));
        return { success: outcome.success, selectionPreserved: selected === ai.activeModel,
          modelsPreserved: JSON.stringify(initial) === JSON.stringify(ai.availableModels),
          fabricatedSuccess: notices.includes('success') };
      } finally {
        window.fetch = fetchOriginal;
      }
    })()
  `);
  assert.deepEqual(result, { success: false, selectionPreserved: true, modelsPreserved: true, fabricatedSuccess: false });
  console.log('PASS P0-AI-01: a failed model pull preserves the inventory and reports failure.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
