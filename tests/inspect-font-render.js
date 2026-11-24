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
  const fileBytes = Array.from(fs.readFileSync(filePath));
  
  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const bytes = new Uint8Array(${JSON.stringify(fileBytes)});
      await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
      await new Promise(r => setTimeout(r, 2000));
      
      // Check loaded fonts in document.fonts
      const fontsInfo = [];
      for (const f of document.fonts.values()) {
        fontsInfo.push({ family: f.family, status: f.status, weight: f.weight, style: f.style });
      }
      
      const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
      const line2 = blocks.find(b => (b.dataset.currentText || '').trim() === 'Repeated Questions');
      
      // Click line 2
      line2.click();
      await new Promise(r => setTimeout(r, 100));
      
      const editor = line2.querySelector('.inline-text-editor');
      const editorStyle = editor ? {
        fontFamily: editor.style.fontFamily,
        fontSize: editor.style.fontSize,
        fontWeight: editor.style.fontWeight,
        computedFontFamily: window.getComputedStyle(editor).fontFamily,
        computedFontWeight: window.getComputedStyle(editor).fontWeight,
      } : null;
      
      // Now type "KING Questions" and commit
      if (editor) {
        editor.textContent = 'KING Questions';
        editor.dispatchEvent(new Event('blur'));
        await new Promise(r => setTimeout(r, 200));
      }
      
      const mask = document.querySelector('[data-mask-for="' + line2.id + '"]');
      const maskStyle = mask ? {
        fontFamily: mask.style.fontFamily,
        fontSize: mask.style.fontSize,
        fontWeight: mask.style.fontWeight,
        computedFontFamily: window.getComputedStyle(mask).fontFamily,
        computedFontWeight: window.getComputedStyle(mask).fontWeight,
      } : null;
      
      return { fontsInfo, editorStyle, maskStyle, line2Data: { ...line2.dataset } };
    })()
  `);
  
  console.log('FONTS INFO:', JSON.stringify(result.fontsInfo, null, 2));
  console.log('EDITOR STYLE:', JSON.stringify(result.editorStyle, null, 2));
  console.log('MASK STYLE:', JSON.stringify(result.maskStyle, null, 2));
  console.log('LINE2 DATA:', JSON.stringify(result.line2Data, null, 2));
  
  app.quit();
});
