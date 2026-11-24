const assert = require('node:assert/strict');

(async () => {
  const { OllamaClient } = await import('../src/ai/ollama-client.js');
  const expected = 'café';
  globalThis.fetch = async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ message: { content: expected } }) + '\n');
    return new Response(new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      }
    }));
  };
  const result = await new OllamaClient().chat({ model: 'fixture', stream: true });
  assert.equal(result, expected);
  console.log('PASS AI-01: byte-split JSON and UTF-8 reconstruct correctly.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
