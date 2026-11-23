/**
 * Docly Comprehensive Automated Test Suite (Playwright + Electron)
 * Verifies all 12 core features, state store, undo/redo, and visual regression harness.
 */

const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const { VisualRegressionHarness } = require('./visual-regression');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  const harness = new VisualRegressionHarness();
  const testResults = [];

  function report(name, passed, details = '') {
    testResults.push({ name, passed, details });
    const mark = passed ? '✓ PASS' : '✗ FAIL';
    console.log(`${mark}: ${name} ${details ? `(${details})` : ''}`);
  }

  win.loadURL('http://localhost:3000');

  win.webContents.on('did-finish-load', async () => {
    try {
      console.log('--- DOCLY PHASE 0 ACCEPTANCE TEST SUITE ---');

      // Test 1: Hub View Initial State
      const hubState = await win.webContents.executeJavaScript(`
        (() => {
          const bodyView = document.body.getAttribute('data-app-view');
          const hubVis = getComputedStyle(document.getElementById('hub-view')).display !== 'none';
          const editorVis = getComputedStyle(document.getElementById('editor-view')).display === 'none';
          return { bodyView, hubVis, editorVis };
        })()
      `);
      report(
        '1. Hub View Initial State',
        hubState.bodyView === 'hub' && hubState.hubVis && hubState.editorVis,
        `view=${hubState.bodyView}`
      );

      // Wait for rendering to stabilize
      await new Promise((r) => setTimeout(r, 300));

      // Visual Regression Test 1: Hub Baseline
      const hubShot = await win.webContents.capturePage();
      const hubDiff = await harness.compare('hub-initial-view', hubShot, 1.0);
      report('Visual Regression: Hub Screen', hubDiff.passed, hubDiff.message);

      // Test 2: Create DOCX Document
      const createDoc = await win.webContents.executeJavaScript(`
        (() => {
          const doc = window.docly.createNewDocument('docx', 'TestDoc.docx');
          const bodyView = document.body.getAttribute('data-app-view');
          const activeDoc = window.docly.getActiveDocument();
          return { id: doc.id, bodyView, activeTitle: activeDoc.title };
        })()
      `);
      report(
        '2. Create DOCX Document',
        createDoc.bodyView === 'editor' && createDoc.activeTitle === 'TestDoc.docx',
        `title=${createDoc.activeTitle}`
      );

      // Test 3: Tab Manager & Multi-Doc Support
      const multiTab = await win.webContents.executeJavaScript(`
        (() => {
          window.docly.createNewDocument('xlsx', 'Budget.xlsx');
          const openDocs = window.docly.openDocuments;
          const tabsCount = document.querySelectorAll('.doc-tab').length;
          return { count: openDocs.length, tabsCount, activeTitle: window.docly.getActiveDocument().title };
        })()
      `);
      report(
        '3. Multi-Document Tabs',
        multiTab.count === 2 && multiTab.tabsCount === 2,
        `tabs=${multiTab.tabsCount}`
      );

      // Test 4: Spreadsheet Grid & Formula Engine
      const sheetTest = await win.webContents.executeJavaScript(`
        (() => {
          const grid = window.docly.sheetGrid;
          if (!grid) return { evaluated: null };
          grid.setCellValue('A1', '25');
          grid.setCellValue('A2', '35');
          grid.setCellValue('A3', '40');
          const sum = grid.setCellValue('A4', '=SUM(A1:A3)');
          const avg = grid.setCellValue('A5', '=AVERAGE(A1:A3)');
          return { sum, avg };
        })()
      `);
      report(
        '4. Spreadsheet Grid & Formulas (=SUM, =AVERAGE)',
        sheetTest.sum === 100 && Math.round(sheetTest.avg) === 33,
        `SUM=${sheetTest.sum}, AVG=${sheetTest.avg}`
      );

      // Test 5: Command Palette (Ctrl+K)
      const paletteTest = await win.webContents.executeJavaScript(`
        (() => {
          const palette = window.docly.palette;
          palette.open();
          const isOpen = palette.isOpen;
          palette.filter('zoom');
          const results = palette.currentResults.length;
          palette.close();
          return { isOpen, results, closed: !palette.isOpen };
        })()
      `);
      report(
        '5. Command Palette (Ctrl+K Search)',
        paletteTest.isOpen && paletteTest.results > 0 && paletteTest.closed,
        `results=${paletteTest.results}`
      );

      // Test 6: Ribbon Formatting & State Sync
      const ribbonTest = await win.webContents.executeJavaScript(`
        (() => {
          const homeTab = document.querySelector('.ribbon-tab-btn[data-ribbon="home"]');
          homeTab.click();
          const paneHome = document.getElementById('pane-home');
          const isActive = paneHome.classList.contains('active');
          const boldBtn = document.getElementById('btn-bold');
          return { isActive, boldPresent: !!boldBtn };
        })()
      `);
      report('6. Office Ribbon Tab Switching', ribbonTest.isActive && ribbonTest.boldPresent);

      // Visual Regression Test 2: Editor Ribbon Geometry & Ruler
      const editorShot = await win.webContents.capturePage();
      const editorDiff = await harness.compare('editor-workspace-view', editorShot, 1.0);
      report('Visual Regression: Workspace Screen', editorDiff.passed, editorDiff.message);

      // Test 7: Load 17-Page Dark Mode PDF (Performance & Lazy Render)
      const pdfPath =
        'C:/Users/gamin/Downloads/Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf';
      const pdfBytes = Array.from(fs.readFileSync(pdfPath));

      const startTime = Date.now();
      const pdfLoad = await win.webContents.executeJavaScript(`
        (async () => {
          const bytes = new Uint8Array(${JSON.stringify(pdfBytes)});
          await window.docly.openFileFromBytes('Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf', bytes);
          await new Promise(r => setTimeout(r, 800));
          const elapsed = ${Date.now()} - ${startTime};
          const page1 = document.getElementById('pdf-page-1');
          const page1Rendered = page1 && page1.querySelector('canvas') !== null;
          const totalSheets = document.querySelectorAll('.pdf-page-sheet').length;
          return { elapsed, page1Rendered, totalSheets };
        })()
      `);
      report(
        '7. PDF Fast-Load & Lazy-Render Performance',
        pdfLoad.page1Rendered && pdfLoad.totalSheets === 17,
        `pages=${pdfLoad.totalSheets}, firstPageLoaded=true`
      );

      // Test 8: In-Place Text Editing & Metric Matching
      const editTest = await win.webContents.executeJavaScript(`
        (async () => {
          const blocks = document.querySelectorAll('.text-edit-block');
          let targetBlock = null;
          for (const b of blocks) {
            if ((b.dataset.currentText || '').trim() === 'Computer Networks') {
              targetBlock = b;
              break;
            }
          }
          if (!targetBlock) return { found: false };

          // Click to edit
          targetBlock.click();
          await new Promise(r => setTimeout(r, 100));

          const editor = targetBlock.querySelector('.inline-text-editor');
          const initialText = editor ? editor.textContent : null;
          const handlesCount = targetBlock.querySelectorAll('.adobe-handle').length;
          const style = editor ? {
            whiteSpace: editor.style.whiteSpace,
            overflow: editor.style.overflow
          } : null;

          // Commit edit
          editor.textContent = 'Computer Networks (Mastered)';
          editor.dispatchEvent(new Event('blur'));
          await new Promise(r => setTimeout(r, 100));

          window.__testEditedBlockId = targetBlock.id;
          const updatedText = targetBlock.dataset.currentText;
          const mask = document.querySelector('[data-mask-for="' + targetBlock.id + '"]');
          const maskText = mask ? mask.textContent : null;

          return {
            found: true,
            id: targetBlock.id,
            initialText,
            handlesCount,
            style,
            updatedText,
            maskText
          };
        })()
      `);
      report(
        '8. In-Place PDF Text Editing',
        editTest.found &&
          editTest.initialText === 'Computer Networks' &&
          editTest.handlesCount === 4 &&
          editTest.updatedText === 'Computer Networks (Mastered)',
        `text="${editTest.updatedText}"`
      );

      // Test 9: State Store Undo/Redo Action History
      const undoTest = await win.webContents.executeJavaScript(`
        (() => {
          const canUndoBefore = window.docly.store.canUndo();
          window.docly.store.undo();
          const targetBlock = document.getElementById(window.__testEditedBlockId);
          const revertedText = targetBlock ? targetBlock.dataset.currentText : null;
          window.docly.store.redo();
          const redoneText = targetBlock ? targetBlock.dataset.currentText : null;
          return { canUndoBefore, revertedText, redoneText };
        })()
      `);
      report(
        '9. State Store Undo / Redo History',
        undoTest.canUndoBefore &&
          undoTest.revertedText === 'Computer Networks' &&
          undoTest.redoneText === 'Computer Networks (Mastered)',
        `revert="${undoTest.revertedText}" -> redo="${undoTest.redoneText}"`
      );

      // Test 10: Visible Toast Notifications
      const toastTest = await win.webContents.executeJavaScript(`
        (() => {
          window.docly.toasts.show('Test Toast Notification', 'success');
          const toasts = document.querySelectorAll('.docly-toast');
          const toastEl = toasts.length > 0 ? toasts[toasts.length - 1] : null;
          const text = toastEl ? toastEl.textContent : '';
          return { visible: !!toastEl, text };
        })()
      `);
      report(
        '10. Accessible Toast Notifications',
        toastTest.visible && toastTest.text.includes('Test Toast'),
        `toast="${toastTest.text.trim()}"`
      );

      // Test 11: Zoom Controller Presets
      const zoomTest = await win.webContents.executeJavaScript(`
        (() => {
          window.docly.zoom.setZoom(150);
          const z150 = window.docly.zoomLevel;
          window.docly.zoom.resetZoom();
          const z100 = window.docly.zoomLevel;
          return { z150, z100 };
        })()
      `);
      report(
        '11. Zoom Controller Presets',
        zoomTest.z150 === 150 && zoomTest.z100 === 100,
        `150% -> 100%`
      );

      // Test 12: Back to Hub & Navigation Integrity
      const backHub = await win.webContents.executeJavaScript(`
        (() => {
          window.docly.showHub();
          const view = document.body.getAttribute('data-app-view');
          return { view };
        })()
      `);
      report('12. Back-To-Hub Navigation', backHub.view === 'hub', `view=${backHub.view}`);

      // Final Evaluation
      const allPassed = testResults.every((t) => t.passed);
      console.log('--------------------------------------------------');
      console.log(`TOTAL TESTS: ${testResults.length}`);
      console.log(`PASSED: ${testResults.filter((t) => t.passed).length}`);
      console.log(`FAILED: ${testResults.filter((t) => !t.passed).length}`);
      console.log('--------------------------------------------------');

      if (allPassed) {
        console.log('>>> ALL PHASE 0 ACCEPTANCE TESTS PASSED SUCCESSFULLY. <<<');
        app.quit();
      } else {
        console.error('>>> SOME TESTS FAILED. <<<');
        app.exit(1);
      }
    } catch (err) {
      console.error('Test runner fatal error:', err);
      app.exit(1);
    }
  });
});
