const assert = require('node:assert/strict');
const path = require('node:path');
const { mkdtempSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', mkdtempSync(path.join(tmpdir(), 'docly-sec-03-')));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const prompt = 'User <strong>text</strong> & punctuation';
      const reply = 'Reply <strong>text</strong> & [p. 2]';
      const input = document.getElementById('ai-user-prompt');
      const send = document.getElementById('ai-submit-prompt-btn');
      window.docly.ai.ask = async (_prompt, _context, onChunk) => {
        onChunk(reply, reply);
        return reply;
      };

      input.value = prompt;
      send.click();
      await Promise.resolve();

      // Exercise the other production submit handler independently.
      send.onclick = null;
      input.value = prompt;
      send.click();
      await Promise.resolve();

      const stream = document.getElementById('ai-chat-stream');
      const model = 'fixture-"quoted"';
      window.docly.ai.availableModels = [model];
      window.docly.ai.activeModel = model;
      window.docly.ai.bindDrawerUI();
      const option = document.querySelector('#ollama-model-select option');

      return {
        rawElements: [...stream.querySelectorAll('.user strong, .assistant strong')].filter((el) => el.textContent === 'text').length,
        users: [...stream.querySelectorAll('.user')].map((el) =>
          (el.querySelector('p') || el).textContent
        ),
        replies: [...stream.querySelectorAll('.ai-citation-link')].map((el) =>
          [el.dataset.page, el.parentElement.textContent]
        ),
        model: [option.value, option.textContent, option.selected]
      };
    })()
  `);

  assert.deepEqual(result, {
    rawElements: 0,
    users: Array(2).fill('User <strong>text</strong> & punctuation'),
    replies: Array(2).fill(['2', 'Reply <strong>text</strong> & [p. 2]']),
    model: ['fixture-"quoted"', 'fixture-"quoted"', true]
  });
  console.log('PASS SEC-03: chat text and model names render literally; citations remain links.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
