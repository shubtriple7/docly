const assert = require('node:assert/strict');

(async () => {
  const { AiRouter } = await import('../src/ai/ai-router.js');
  globalThis.window = {
    electronAPI: { startOllamaService: async () => ({ success: true }) }
  };
  const original = globalThis.setTimeout;
  globalThis.setTimeout = (callback) => queueMicrotask(callback);
  try {
    const ai = new AiRouter(null);
    ai.ollama = { isOnline: async () => false };
    assert.equal((await ai.startOllamaService()).success, false);
  } finally {
    globalThis.setTimeout = original;
  }
  console.log('PASS SEC-07: a process launch without a ready service reports failure.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
