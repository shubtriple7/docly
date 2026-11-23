const { app, BrowserWindow } = require('electron');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false } });
  win.loadURL('http://localhost:3000');
  win.webContents.on('did-finish-load', async () => {
    try {
      const pdfBytes = Array.from(fs.readFileSync('C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf'));
      const res = await win.webContents.executeJavaScript(`
        (async () => {
          const bytes = new Uint8Array(${JSON.stringify(pdfBytes)});
          const doc = await pdfjsLib.getDocument({ data: bytes }).promise;
          const page = await doc.getPage(1);
          const viewport = page.getViewport({ scale: 1.0 });
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          const ctx = canvas.getContext('2d');
          await page.render({ canvasContext: ctx, viewport }).promise;

          const textContent = await page.getTextContent();
          const fontMap = {};
          textContent.items.forEach(item => {
            if (!item.fontName || fontMap[item.fontName]) return;
            const fontObj = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null;
            fontMap[item.fontName] = {
              id: item.fontName,
              name: fontObj ? fontObj.name : null,
              loadedName: fontObj ? fontObj.loadedName : null,
              bold: fontObj ? fontObj.bold : null,
              italic: fontObj ? fontObj.italic : null
            };
          });

          return fontMap;
        })()
      `);
      console.log('Font map after render:', JSON.stringify(res, null, 2));
      app.quit();
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  });
});
