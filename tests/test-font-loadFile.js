const { app, BrowserWindow } = require('electron');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  await new Promise(r => setTimeout(r, 1000));

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      await document.fonts.ready;
      const fonts = [];
      for (const f of document.fonts.values()) {
        fonts.push({ family: f.family, weight: f.weight, status: f.status });
      }
      return {
        tinosCheck: document.fonts.check('16px Tinos'),
        tinosBoldCheck: document.fonts.check('bold 16px Tinos'),
        arimoCheck: document.fonts.check('16px Arimo'),
        fonts
      };
    })()
  `);

  console.log('RESULT:', JSON.stringify(result, null, 2));
  app.quit();
});
