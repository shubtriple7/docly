/**
 * Docly Open Document & Drag-and-Drop Acceptance Test Suite
 * 
 * Verifies:
 * 1. File selection via hidden file input (Browse computer...)
 * 2. Drag-and-drop on #hub-drop-zone
 * 3. Drag-and-drop on #hub-view (the main page)
 * 4. Drag-and-drop on window/body
 * 5. Hub sidebar "Open local file" button (#hub-open-file-btn)
 * 6. Hub "Browse computer..." button (#hub-browse-computer-btn)
 * 7. File drawer "Open Document..." button (#btn-file-tab-open)
 * 8. Native IPC file open event ('app:open-file')
 * 9. Hub Recent Files table opening
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1440,
    height: 960,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      preload: path.join(__dirname, '../preload.js')
    }
  });

  const results = [];
  function report(name, passed, details = '') {
    results.push({ name, passed, details });
    const mark = passed ? '✓ PASS' : '✗ FAIL';
    console.log(`${mark}: ${name} ${details ? `(${details})` : ''}`);
  }

  await win.loadURL('http://localhost:3000');

  // Wait until window.docly is initialized
  for (let i = 0; i < 50; i++) {
    const ready = await win.webContents.executeJavaScript('!!(window.docly && window.docly.tabManager)').catch(() => false);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  try {
    console.log('\n======================================================');
    console.log('   DOCLY FILE OPEN & DRAG-AND-DROP ACCEPTANCE TESTS   ');
    console.log('======================================================\n');

    // ─────────────────────────────────────────────────────────────────
    // TEST 1: SELECT FILE VIA HIDDEN FILE INPUT (#hidden-file-input)
    // ─────────────────────────────────────────────────────────────────
    const inputRes = await win.webContents.executeJavaScript(`
      (async () => {
        const input = document.getElementById('hidden-file-input');
        if (!input) return { exists: false };

        // Emulate selecting a file from file picker
        const content = '%PDF-1.4 Test PDF Content';
        const file = new File([content], 'Picker_Selected.pdf', { type: 'application/pdf' });
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));

        // Wait for tab creation
        await new Promise(r => setTimeout(r, 200));

        const docs = window.docly.store.getState().documents;
        const opened = docs.find(d => d.title === 'Picker_Selected.pdf');
        const view = window.docly.store.getState().currentView;

        return {
          exists: true,
          opened: Boolean(opened),
          docType: opened ? opened.type : '',
          view
        };
      })()
    `);

    report('1. Select File via File Input Picker', inputRes.exists && inputRes.opened && inputRes.view === 'editor',
      `exists=${inputRes.exists}, opened=${inputRes.opened}, view="${inputRes.view}"`);

    // Reset view to hub for next tests
    await win.webContents.executeJavaScript(`window.docly.showHub();`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 2: DRAG AND DROP ON #hub-drop-zone
    // ─────────────────────────────────────────────────────────────────
    const dropZoneRes = await win.webContents.executeJavaScript(`
      (async () => {
        const dropZone = document.getElementById('hub-drop-zone');
        if (!dropZone) return { exists: false };

        // Test dragover highlight
        dropZone.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true }));
        const isDragActive = dropZone.classList.contains('drag-active') || dropZone.style.borderColor.includes('235') || dropZone.style.borderColor.includes('149');

        // Test drop
        const file = new File(['Sample DOCX Body'], 'Dropped_On_Zone.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const dropEvt = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
        dropZone.dispatchEvent(dropEvt);

        await new Promise(r => setTimeout(r, 200));

        const docs = window.docly.store.getState().documents;
        const opened = docs.find(d => d.title === 'Dropped_On_Zone.docx');
        const view = window.docly.store.getState().currentView;

        return {
          exists: true,
          dragActive: isDragActive,
          opened: Boolean(opened),
          view
        };
      })()
    `);

    report('2. Drag and Drop on #hub-drop-zone', dropZoneRes.exists && dropZoneRes.opened && dropZoneRes.view === 'editor',
      `exists=${dropZoneRes.exists}, opened=${dropZoneRes.opened}, view="${dropZoneRes.view}"`);

    // Reset view to hub for next tests
    await win.webContents.executeJavaScript(`window.docly.showHub();`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 3: DRAG AND DROP ON MAIN PAGE (#hub-view)
    // ─────────────────────────────────────────────────────────────────
    const hubViewDropRes = await win.webContents.executeJavaScript(`
      (async () => {
        const hubView = document.getElementById('hub-view');
        if (!hubView) return { exists: false };

        const file = new File(['Sample Spreadsheet'], 'Dropped_On_Hub_Page.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const dropEvt = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
        hubView.dispatchEvent(dropEvt);

        await new Promise(r => setTimeout(r, 200));

        const docs = window.docly.store.getState().documents;
        const opened = docs.find(d => d.title === 'Dropped_On_Hub_Page.xlsx');
        const view = window.docly.store.getState().currentView;

        return {
          exists: true,
          opened: Boolean(opened),
          view
        };
      })()
    `);

    report('3. Drag and Drop on Main Page (#hub-view)', hubViewDropRes.exists && hubViewDropRes.opened && hubViewDropRes.view === 'editor',
      `opened=${hubViewDropRes.opened}, view="${hubViewDropRes.view}"`);

    // Reset view to hub for next tests
    await win.webContents.executeJavaScript(`window.docly.showHub();`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 4: DRAG AND DROP ON GLOBAL WINDOW
    // ─────────────────────────────────────────────────────────────────
    const windowDropRes = await win.webContents.executeJavaScript(`
      (async () => {
        const file = new File(['Sample Presentation Content'], 'Dropped_On_Window.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' });
        const dt = new DataTransfer();
        dt.items.add(file);
        const dropEvt = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt });
        window.dispatchEvent(dropEvt);

        await new Promise(r => setTimeout(r, 200));

        const docs = window.docly.store.getState().documents;
        const opened = docs.find(d => d.title === 'Dropped_On_Window.pptx');
        const view = window.docly.store.getState().currentView;

        return {
          opened: Boolean(opened),
          view
        };
      })()
    `);

    report('4. Drag and Drop on Global Window', windowDropRes.opened && windowDropRes.view === 'editor',
      `opened=${windowDropRes.opened}, view="${windowDropRes.view}"`);

    // Reset view to hub
    await win.webContents.executeJavaScript(`window.docly.showHub();`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 5: HUB SIDEBAR "OPEN LOCAL FILE" BUTTON (#hub-open-file-btn)
    // ─────────────────────────────────────────────────────────────────
    const hubOpenBtnRes = await win.webContents.executeJavaScript(`
      (() => {
        const btn = document.getElementById('hub-open-file-btn');
        if (!btn) return { exists: false };

        let promptFired = false;
        const origPrompt = window.docly.openFileDialogPrompt;
        window.docly.openFileDialogPrompt = () => { promptFired = true; };

        btn.click();

        // Restore
        window.docly.openFileDialogPrompt = origPrompt;

        return {
          exists: true,
          promptFired
        };
      })()
    `);

    report('5. Hub Sidebar "Open Local File" Button Click', hubOpenBtnRes.exists && hubOpenBtnRes.promptFired,
      `exists=${hubOpenBtnRes.exists}, promptFired=${hubOpenBtnRes.promptFired}`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 6: HUB "BROWSE COMPUTER..." BUTTON (#hub-browse-computer-btn)
    // ─────────────────────────────────────────────────────────────────
    const browseBtnRes = await win.webContents.executeJavaScript(`
      (() => {
        const btn = document.getElementById('hub-browse-computer-btn');
        if (!btn) return { exists: false };

        let promptFired = false;
        const origPrompt = window.docly.openFileDialogPrompt;
        window.docly.openFileDialogPrompt = () => { promptFired = true; };

        btn.click();

        window.docly.openFileDialogPrompt = origPrompt;

        return {
          exists: true,
          promptFired
        };
      })()
    `);

    report('6. Hub "Browse Computer..." Button Click', browseBtnRes.exists && browseBtnRes.promptFired,
      `exists=${browseBtnRes.exists}, promptFired=${browseBtnRes.promptFired}`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 7: FILE MENU "OPEN DOCUMENT..." BUTTON (#btn-file-tab-open)
    // ─────────────────────────────────────────────────────────────────
    const fileMenuOpenRes = await win.webContents.executeJavaScript(`
      (() => {
        const btn = document.getElementById('btn-file-tab-open');
        if (!btn) return { exists: false };

        let promptFired = false;
        const origPrompt = window.docly.openFileDialogPrompt;
        window.docly.openFileDialogPrompt = () => { promptFired = true; };

        btn.click();

        window.docly.openFileDialogPrompt = origPrompt;

        return {
          exists: true,
          promptFired
        };
      })()
    `);

    report('7. File Menu "Open Document..." Button Click', fileMenuOpenRes.exists && fileMenuOpenRes.promptFired,
      `exists=${fileMenuOpenRes.exists}, promptFired=${fileMenuOpenRes.promptFired}`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 8: NATIVE IPC OPEN FILE EVENT ('app:open-file')
    // ─────────────────────────────────────────────────────────────────
    win.webContents.send('app:open-file', {
      fileName: 'Native_Explorer_Opened.docx',
      filePath: 'D:/Documents/Native_Explorer_Opened.docx',
      bytes: Array.from(Buffer.from('Native Explorer Document Body'))
    });

    await new Promise(r => setTimeout(r, 300));

    const ipcRes = await win.webContents.executeJavaScript(`
      (() => {
        const docs = window.docly.store.getState().documents;
        const opened = docs.find(d => d.title === 'Native_Explorer_Opened.docx');
        const view = window.docly.store.getState().currentView;

        return {
          opened: Boolean(opened),
          docType: opened ? opened.type : '',
          view
        };
      })()
    `);

    report('8. Native IPC File Open Handler (Double-Click / Open With)', ipcRes.opened && ipcRes.view === 'editor',
      `opened=${ipcRes.opened}, type="${ipcRes.docType}", view="${ipcRes.view}"`);

    // Reset view to hub
    await win.webContents.executeJavaScript(`window.docly.showHub();`);

    // ─────────────────────────────────────────────────────────────────
    // TEST 9: HUB RECENT FILES TABLE OPENING
    // ─────────────────────────────────────────────────────────────────
    const recentRes = await win.webContents.executeJavaScript(`
      (async () => {
        const firstBtn = document.querySelector('.btn-open-recent');
        if (!firstBtn) return { hasBtn: false };

        firstBtn.click();
        await new Promise(r => setTimeout(r, 400));

        const docs = window.docly.store.getState().documents;
        const hasSample = docs.some(d => d.title.includes('Computer_Networks'));
        const view = window.docly.store.getState().currentView;

        return {
          hasBtn: true,
          hasSample,
          view
        };
      })()
    `);

    report('9. Hub Recent Files Table Row Open Click', recentRes.hasBtn && recentRes.hasSample && recentRes.view === 'editor',
      `hasBtn=${recentRes.hasBtn}, loadedSample=${recentRes.hasSample}, view="${recentRes.view}"`);

    // SUMMARY
    const totalPassed = results.filter((r) => r.passed).length;
    console.log('\n------------------------------------------------------');
    console.log(`TOTAL ACCEPTANCE TESTS: ${results.length}`);
    console.log(`PASSED: ${totalPassed}`);
    console.log(`FAILED: ${results.length - totalPassed}`);
    console.log('------------------------------------------------------\n');

    if (totalPassed === results.length) {
      console.log('>>> ALL OPEN DOCUMENT & DRAG-AND-DROP TESTS PASSED! <<<\n');
      process.exit(0);
    } else {
      console.error('>>> SOME TESTS FAILED! <<<\n');
      process.exit(1);
    }
  } catch (err) {
    console.error('Fatal Test Exception:', err);
    process.exit(1);
  }
});
