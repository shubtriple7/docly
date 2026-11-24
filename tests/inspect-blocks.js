const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  win.webContents.on('console-message', (e, level, message) => {
    console.log('[RENDERER]:', message);
  });
  await win.loadURL('http://localhost:3000');
  await new Promise(r => setTimeout(r, 1000));
  
  const filePath = 'C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf';
  if (!fs.existsSync(filePath)) {
    console.error('File not found:', filePath);
    app.quit();
    return;
  }
  const fileBytes = Array.from(fs.readFileSync(filePath));
  
  await win.webContents.executeJavaScript(`
    (async () => {
      const bytes = new Uint8Array(${JSON.stringify(fileBytes)});
      await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
      await new Promise(r => setTimeout(r, 2000));
      
      const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
      console.log('TOTAL BLOCKS ON PAGE 1: ' + blocks.length);
      blocks.forEach((b, idx) => {
        console.log(idx + ' TEXT: ' + JSON.stringify(b.dataset.currentText) + ' PRIMARY: ' + b.dataset.primaryFamily + ' WEIGHT: ' + b.dataset.fontWeight + ' FONTFAMILY: ' + b.dataset.fontFamily + ' TTF: ' + b.dataset.ttfFile);
      });
    })()
  `);
  
  await new Promise(r => setTimeout(r, 1000));
  app.quit();
});
