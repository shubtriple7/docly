const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1200, height: 900, show: false });
  await win.loadURL('http://localhost:3000');
  await new Promise(r => setTimeout(r, 1000));
  
  const filePath = 'C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf';
  const fileBytes = Array.from(fs.readFileSync(filePath));
  
  await win.webContents.executeJavaScript(`
    (async () => {
      const bytes = new Uint8Array(${JSON.stringify(fileBytes)});
      await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
      await new Promise(r => setTimeout(r, 2000));
    })()
  `);
  
  // Capture original page 1
  const page1 = await win.webContents.executeJavaScript(`
    (() => {
      const el = document.querySelector('#pdf-page-1');
      const rect = el.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) };
    })()
  `);
  
  const imgOrig = await win.webContents.capturePage(page1);
  fs.writeFileSync('tests/page1-original-capture.png', imgOrig.toPNG());
  console.log('Saved tests/page1-original-capture.png');

  // Now click Repeated Questions and edit to KING Questions
  await win.webContents.executeJavaScript(`
    (async () => {
      const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
      const line2 = blocks.find(b => (b.dataset.currentText || '').trim() === 'Repeated Questions');
      line2.click();
      await new Promise(r => setTimeout(r, 100));
      const editor = line2.querySelector('.inline-text-editor');
      editor.textContent = 'KING Questions';
      editor.dispatchEvent(new Event('blur'));
      await new Promise(r => setTimeout(r, 300));
    })()
  `);

  const imgEdited = await win.webContents.capturePage(page1);
  fs.writeFileSync('tests/page1-edited-capture.png', imgEdited.toPNG());
  console.log('Saved tests/page1-edited-capture.png');

  app.quit();
});
