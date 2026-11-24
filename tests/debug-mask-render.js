const { app, BrowserWindow } = require('electron');
const fs = require('fs');

app.whenReady().then(async () => {
  // Use a visible window offscreen or visible on desktop
  const win = new BrowserWindow({
    width: 1280,
    height: 900,
    show: true,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  await win.loadURL('http://localhost:3000');
  await new Promise(r => setTimeout(r, 1200));

  const filePath = 'C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf';
  const fileBytes = Array.from(fs.readFileSync(filePath));

  await win.webContents.executeJavaScript(`
    (async () => {
      const bytes = new Uint8Array(${JSON.stringify(fileBytes)});
      await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
      await new Promise(r => setTimeout(r, 2000));
    })()
  `);

  await new Promise(r => setTimeout(r, 500));

  // Take screenshot of original title area
  const origImg = await win.webContents.capturePage({ x: 200, y: 150, width: 800, height: 350 });
  fs.writeFileSync('C:/Users/gamin/.gemini/antigravity/brain/a0b2104f-3f55-4459-8b55-9725d8437c15/live_before_edit.png', origImg.toPNG());

  // Perform edit on line 2
  await win.webContents.executeJavaScript(`
    (async () => {
      const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
      const line2 = blocks.find(b => (b.dataset.currentText || '').trim() === 'Repeated Questions');
      line2.click();
      await new Promise(r => setTimeout(r, 100));

      const editor = line2.querySelector('.inline-text-editor');
      editor.textContent = 'KING Questions';
      editor.dispatchEvent(new Event('blur'));
    })()
  `);

  // Wait a moment for paint
  await new Promise(r => setTimeout(r, 800));

  // Take screenshot of edited title area
  const editedImg = await win.webContents.capturePage({ x: 200, y: 150, width: 800, height: 350 });
  fs.writeFileSync('C:/Users/gamin/.gemini/antigravity/brain/a0b2104f-3f55-4459-8b55-9725d8437c15/live_after_edit.png', editedImg.toPNG());

  app.quit();
});
