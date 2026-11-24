const { diagnosticArtifact } = require('./diagnostic-artifacts');
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 800, height: 400, show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  
  const imgData = await win.webContents.executeJavaScript(`
    (async () => {
      await document.fonts.load('30px Tinos');
      await document.fonts.load('bold 30px Tinos');
      
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 200;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 600, 200);
      
      ctx.fillStyle = '#000000';
      ctx.font = '30px Tinos';
      ctx.fillText('KING Questions (Tinos 400)', 20, 60);
      
      ctx.font = 'bold 30px Tinos';
      ctx.fillText('KING Questions (Tinos 700)', 20, 120);
      
      ctx.font = 'bold 30px Arimo';
      ctx.fillText('KING Questions (Arimo 700)', 20, 180);
      
      return canvas.toDataURL();
    })()
  `);
  
  const base64 = imgData.replace(/^data:image\/\w+;base64,/, '');
  fs.writeFileSync(diagnosticArtifact('tinos_vs_arimo.png'), Buffer.from(base64, 'base64'));
  console.log('Saved tinos_vs_arimo.png');
  app.quit();
});
