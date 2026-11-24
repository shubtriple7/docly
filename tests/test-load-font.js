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

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      try {
        const loaded = await document.fonts.load('16px Tinos');
        console.log('document.fonts.load result:', loaded);
        return {
          success: true,
          loadedCount: loaded.length,
          tinosCheck: document.fonts.check('16px Tinos'),
          loadedStatus: loaded.map(f => ({ family: f.family, status: f.status, weight: f.weight }))
        };
      } catch (err) {
        return {
          success: false,
          error: err.message
        };
      }
    })()
  `);

  console.log('RESULT OF LOAD:', JSON.stringify(result, null, 2));
  app.quit();
});
