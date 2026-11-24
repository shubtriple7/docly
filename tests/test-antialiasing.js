const { diagnosticArtifact } = require('./diagnostic-artifacts');
const { app, BrowserWindow } = require('electron');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 800, height: 400, show: true });
  await win.loadURL('about:blank');
  
  await win.webContents.executeJavaScript(`
    (async () => {
      document.body.style.background = '#ffffff';
      
      const d1 = document.createElement('div');
      d1.style.fontSize = '30px';
      d1.style.color = '#000000';
      d1.style.fontFamily = 'Georgia, serif';
      d1.textContent = 'KING Questions (Standard)';
      document.body.appendChild(d1);
      
      const d2 = document.createElement('div');
      d2.style.fontSize = '30px';
      d2.style.color = '#000000';
      d2.style.fontFamily = 'Georgia, serif';
      d2.style.webkitFontSmoothing = 'antialiased';
      d2.style.transform = 'translateZ(0)';
      d2.style.opacity = '0.999';
      d2.textContent = 'KING Questions (Grayscale Antialiased)';
      document.body.appendChild(d2);
    })()
  `);
  
  await new Promise(r => setTimeout(r, 600));
  const img = await win.webContents.capturePage();
  fs.writeFileSync(diagnosticArtifact('antialiasing_test.png'), img.toPNG());
  app.quit();
});
