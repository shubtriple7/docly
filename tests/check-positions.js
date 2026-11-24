const { app, BrowserWindow } = require('electron');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  await win.loadURL('http://localhost:3000');
  await new Promise(r => setTimeout(r, 1000));
  
  const filePath = 'C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf';
  const fileBytes = Array.from(fs.readFileSync(filePath));
  
  const blocks = await win.webContents.executeJavaScript(`
    (async () => {
      const bytes = new Uint8Array(${JSON.stringify(fileBytes)});
      await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
      await new Promise(r => setTimeout(r, 2000));
      
      const elBlocks = Array.from(document.querySelectorAll('.text-edit-block')).slice(0, 5);
      return elBlocks.map(b => ({
        id: b.id,
        text: b.dataset.currentText,
        left: b.style.left,
        top: b.style.top,
        width: b.style.width,
        height: b.style.height,
        pdfX: b.dataset.pdfX,
        pdfY: b.dataset.pdfY,
        fontSizePx: b.dataset.fontSizePx,
        pdfFontSize: b.dataset.pdfFontSize,
      }));
    })()
  `);
  
  console.log(JSON.stringify(blocks, null, 2));
  app.quit();
});
