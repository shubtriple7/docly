/**
 * Docly Visual Capture & Diff Generator
 * Captures before/after screenshots of the in-place edited line
 * and saves side-by-side proof to the artifact directory.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const artifactDir = 'C:/Users/gamin/.gemini/antigravity/brain/a0b2104f-3f55-4459-8b55-9725d8437c15';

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

  win.loadURL('http://localhost:3000');

  win.webContents.on('did-finish-load', async () => {
    try {
      console.log('Capturing before & after editing screenshots...');

      // 1. Dark Mode PDF Capture
      const darkPdfPath =
        'C:/Users/gamin/Downloads/Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf';
      const darkBytes = Array.from(fs.readFileSync(darkPdfPath));

      await win.webContents.executeJavaScript(`
        (async () => {
          const bytes = new Uint8Array(${JSON.stringify(darkBytes)});
          await window.docly.openFileFromBytes('Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf', bytes);
          // Wait for canvas render and compositor paint
          await new Promise(r => setTimeout(r, 1200));
          const page = document.getElementById('pdf-page-1');
          if (page) page.scrollIntoView();
          await new Promise(r => setTimeout(r, 300));
        })()
      `);

      const darkRect = await win.webContents.executeJavaScript(`
        (() => {
          const page = document.getElementById('pdf-page-1');
          if (!page) return null;
          const r = page.getBoundingClientRect();
          return {
            x: Math.max(0, Math.round(r.left)),
            y: Math.max(0, Math.round(r.top)),
            width: Math.round(r.width),
            height: Math.min(500, Math.round(r.height))
          };
        })()
      `);
      console.log('darkRect:', darkRect);

      // Capture Dark Mode Original Page 1
      const page1Before = await win.webContents.capturePage(darkRect);
      fs.writeFileSync(path.join(artifactDir, 'phase1_darkmode_original.png'), page1Before.toPNG());

      // Perform in-place edit on "Computer Networks"
      await win.webContents.executeJavaScript(`
        (async () => {
          const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
          const title = blocks.find(b => (b.dataset.currentText || '').includes('Computer Networks'));
          if (title) {
            window.docly.textEngine.commitTextChange(title, 'Computer Networks (Advanced)');
          }
          await new Promise(r => setTimeout(r, 200));
        })()
      `);

      const page1Edited = await win.webContents.capturePage(darkRect);
      fs.writeFileSync(path.join(artifactDir, 'phase1_darkmode_edited.png'), page1Edited.toPNG());

      // 2. Serif PDF Capture
      const serifPdfPath =
        'C:/Users/gamin/Downloads/Computer Networks Revision Notes for Repeated Questions.pdf';
      const serifBytes = Array.from(fs.readFileSync(serifPdfPath));

      await win.webContents.executeJavaScript(`
        (async () => {
          const bytes = new Uint8Array(${JSON.stringify(serifBytes)});
          await window.docly.openFileFromBytes('Computer Networks Revision Notes for Repeated Questions.pdf', bytes);
          await new Promise(r => setTimeout(r, 1200));
          const page = document.getElementById('pdf-page-1');
          if (page) page.scrollIntoView();
          await new Promise(r => setTimeout(r, 300));
        })()
      `);

      const serifRect = await win.webContents.executeJavaScript(`
        (() => {
          const page = document.getElementById('pdf-page-1');
          if (!page) return null;
          const r = page.getBoundingClientRect();
          return {
            x: Math.max(0, Math.round(r.left)),
            y: Math.max(0, Math.round(r.top)),
            width: Math.round(r.width),
            height: Math.min(500, Math.round(r.height))
          };
        })()
      `);
      console.log('serifRect:', serifRect);

      // Capture Serif Original
      const serifBefore = await win.webContents.capturePage(serifRect);
      fs.writeFileSync(path.join(artifactDir, 'phase1_serif_original.png'), serifBefore.toPNG());

      // Edit "Repeated Questions" to "KING Questions"
      await win.webContents.executeJavaScript(`
        (async () => {
          const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
          const line2 = blocks.find(b => (b.dataset.currentText || '').includes('Repeated Questions'));
          if (line2) {
            window.docly.textEngine.commitTextChange(line2, 'KING Questions');
          }
          await new Promise(r => setTimeout(r, 200));
        })()
      `);

      const serifEdited = await win.webContents.capturePage(serifRect);
      fs.writeFileSync(path.join(artifactDir, 'phase1_serif_edited_king.png'), serifEdited.toPNG());

      console.log('Screenshots saved successfully with exact page coordinates!');
      app.quit();
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  });
});
