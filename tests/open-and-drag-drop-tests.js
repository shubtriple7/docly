const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const { PDFDocument } = require('pdf-lib');

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'docly-open-'));
app.setPath('userData', profile);
require('../main.js');

app.whenReady().then(async () => {
  const win = BrowserWindow.getAllWindows()[0];
  if (win.webContents.isLoading()) await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  const contents = win.webContents;
  contents.on('console-message', (event) => console.log(event.message));
  const evaluate = (source) => contents.executeJavaScript(source);
  async function waitForTitle(name) {
    for (let i = 0; i < 400; i++) {
      if (await evaluate('window.docly.getActiveDocument()?.title === ' + JSON.stringify(name))) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.fail('Timed out opening ' + name);
  }

  const filename = path.join(profile, 'Actual résumé.txt');
  fs.writeFileSync(filename, 'Contents from the picker');
  contents.debugger.attach('1.3');
  const send = (command, args) => contents.debugger.sendCommand(command, args);
  const { root } = await send('DOM.getDocument');
  const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#hidden-file-input' });
  await send('DOM.setFileInputFiles', { nodeId, files: [filename] });
  contents.debugger.detach();
  await waitForTitle(path.basename(filename));
  assert.equal(await evaluate('Boolean(window.docly.getActiveDocument().filePath)'), true);
  assert.equal(await evaluate('document.getElementById("active-document-body").textContent.includes("Contents from the picker")'), true);

  await evaluate('window.docly.showHub()');
  fs.writeFileSync(filename, 'Different contents on disk');
  await evaluate('document.querySelector(".btn-open-recent").click()');
  for (let i = 0; i < 400; i++) {
    if (await evaluate('document.getElementById("active-document-body").textContent.includes("Different contents on disk")')) break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  assert.equal(await evaluate('document.getElementById("active-document-body").textContent.includes("Different contents on disk")'), true);

  const document = await PDFDocument.create();
  document.addPage().drawText('Drop fixture page');
  const bytes = Array.from(await document.save());
  for (const [index, target] of ['#hub-drop-zone', '#hub-view', 'window'].entries()) {
    const name = 'Dropped ' + index + '.pdf';
    const targetExpression = target === 'window' ? 'window' : 'document.querySelector(' + JSON.stringify(target) + ')';
    await evaluate(`
      (() => {
        window.docly.showHub();
        const files = new DataTransfer();
        files.items.add(new File([new Uint8Array(${JSON.stringify(bytes)})], ${JSON.stringify(name)}));
        ${targetExpression}.dispatchEvent(new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true }));
      })()
    `);
    await waitForTitle(name);
    const getText = `(async () => {
      const page = await window.docly.pdfViewer.pdfDoc?.getPage(1);
      return page ? (await page.getTextContent()).items.map(item => item.str).join(' ') : '';
    })()`;
    let text = '';
    for (let i = 0; i < 120; i++) {
      text = await evaluate(getText);
      if (text === 'Drop fixture page') break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    assert.equal(text, 'Drop fixture page', name);
  }
  console.log('PASS QA-03: real picker bytes, recent-file reload, and three PDF drop routes.');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
