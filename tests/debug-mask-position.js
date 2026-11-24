const { app, BrowserWindow } = require('electron');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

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

  const debugInfo = await win.webContents.executeJavaScript(`
    (async () => {
      const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
      const line2 = blocks.find(b => (b.dataset.currentText || '').trim() === 'Repeated Questions');
      line2.click();
      await new Promise(r => setTimeout(r, 100));

      const editor = line2.querySelector('.inline-text-editor');
      editor.textContent = 'KING Questions';
      editor.dispatchEvent(new Event('blur'));
      await new Promise(r => setTimeout(r, 500));

      const mask = document.querySelector('[data-mask-for="' + line2.id + '"]');
      const pageWrap = document.querySelector('#pdf-page-1');
      const canvas = pageWrap.querySelector('canvas');
      const overlay = pageWrap.querySelector('.page-edit-overlay');

      const maskRect = mask.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      const overlayRect = overlay.getBoundingClientRect();
      const pageWrapRect = pageWrap.getBoundingClientRect();

      // Check what element is at the center of the mask!
      const centerX = maskRect.left + maskRect.width / 2;
      const centerY = maskRect.top + maskRect.height / 2;
      const elementAtPoint = document.elementFromPoint(centerX, centerY);

      return {
        maskRect: { left: maskRect.left, top: maskRect.top, width: maskRect.width, height: maskRect.height },
        canvasRect: { left: canvasRect.left, top: canvasRect.top, width: canvasRect.width, height: canvasRect.height },
        overlayRect: { left: overlayRect.left, top: overlayRect.top, width: overlayRect.width, height: overlayRect.height },
        pageWrapRect: { left: pageWrapRect.left, top: pageWrapRect.top, width: pageWrapRect.width, height: pageWrapRect.height },
        centerX,
        centerY,
        elementAtPointTag: elementAtPoint ? elementAtPoint.tagName : null,
        elementAtPointClass: elementAtPoint ? elementAtPoint.className : null,
        elementAtPointId: elementAtPoint ? elementAtPoint.id : null,
        maskParentTag: mask.parentElement.tagName,
        maskParentClass: mask.parentElement.className,
        maskParentStyle: mask.parentElement.getAttribute('style'),
      };
    })()
  `);

  console.log('DEBUG INFO:', JSON.stringify(debugInfo, null, 2));
  app.quit();
});
