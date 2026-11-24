const { app, BrowserWindow } = require('electron');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1200, height: 900, show: false });
  await win.loadURL('http://localhost:3000');
  await new Promise(r => setTimeout(r, 1000));
  
  const filePath = 'C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf';
  const fileBytes = Array.from(fs.readFileSync(filePath));
  
  const info = await win.webContents.executeJavaScript(`
    (async () => {
      const bytes = new Uint8Array(${JSON.stringify(fileBytes)});
      await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
      await new Promise(r => setTimeout(r, 2000));
      
      const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
      const line2 = blocks.find(b => (b.dataset.currentText || '').trim() === 'Repeated Questions');
      line2.click();
      await new Promise(r => setTimeout(r, 100));
      const editor = line2.querySelector('.inline-text-editor');
      editor.textContent = 'KING Questions';
      editor.dispatchEvent(new Event('blur'));
      await new Promise(r => setTimeout(r, 300));
      
      const mask = document.querySelector('[data-mask-for="' + line2.id + '"]');
      const pageWrap = document.querySelector('#pdf-page-1');
      const canvas = pageWrap.querySelector('canvas');
      const overlay = pageWrap.querySelector('.page-edit-overlay');
      
      return {
        maskExists: !!mask,
        maskHTML: mask ? mask.outerHTML : null,
        maskParent: mask ? mask.parentElement.className : null,
        overlayChildrenCount: overlay ? overlay.children.length : 0,
        maskOffsetTop: mask ? mask.offsetTop : null,
        maskOffsetLeft: mask ? mask.offsetLeft : null,
        maskOffsetWidth: mask ? mask.offsetWidth : null,
        maskOffsetHeight: mask ? mask.offsetHeight : null,
        overlayOffsetTop: overlay ? overlay.offsetTop : null,
        overlayOffsetLeft: overlay ? overlay.offsetLeft : null,
        canvasOffsetTop: canvas ? canvas.offsetTop : null,
        canvasOffsetLeft: canvas ? canvas.offsetLeft : null,
        canvasZIndex: window.getComputedStyle(canvas).zIndex,
        overlayZIndex: window.getComputedStyle(overlay).zIndex,
      };
    })()
  `);
  
  console.log('INFO:', JSON.stringify(info, null, 2));
  app.quit();
});
