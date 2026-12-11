/**
 * Docly Ribbon Tabs & PDF Actions End-to-End Test Suite
 * Runs under production-identical webPreferences (contextIsolation: true, sandbox: true)
 * and verifies real DOM clicks on Home, Insert, Layout, Review, View, PDF Tools, and AI & Plugins.
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

ipcMain.handle('store:get-study-data', async () => ({}));
ipcMain.handle('store:save-study-data', async () => ({ success: true }));
ipcMain.handle('store:get-settings', async () => null);
ipcMain.handle('store:save-settings', async () => ({ success: true }));
ipcMain.handle('store:get-embeddings', async () => null);
ipcMain.handle('store:save-embeddings', async () => ({ success: true }));
ipcMain.handle('session:get', async () => null);
ipcMain.handle('session:save', async () => ({ success: true }));
ipcMain.handle('session:clear', async () => ({ success: true }));
ipcMain.handle('system:get-app-info', async () => ({ version: '1.0.0', electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node }));
ipcMain.handle('log:crash', async () => ({ success: true }));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1360,
    height: 900,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  });

  const results = [];
  function report(name, passed, details = '') {
    results.push({ name, passed, details });
    const mark = passed ? 'PASS' : 'FAIL';
    console.log(`${mark}: ${name} ${details ? `(${details})` : ''}`);
  }

  await win.loadURL(process.env.DOCLY_TEST_ORIGIN || 'http://127.0.0.1:3000');

  for (let i = 0; i < 50; i++) {
    const ready = await win.webContents.executeJavaScript('!!(window.docly && window.docly.commands)').catch(() => false);
    if (ready) break;
    await new Promise((r) => setTimeout(r, 100));
  }

  try {
    console.log('\n======================================================');
    console.log('   DOCLY RIBBON & PDF TOOLS END-TO-END TESTS          ');
    console.log('======================================================\n');

    const res = await win.webContents.executeJavaScript(`
      (async () => {
        const errors = [];
        window.addEventListener('error', (e) => errors.push(e.message));
        window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));

        // Intercept file picker & unsupported prompt
        let filePickerCalls = 0;
        let promptCalls = 0;
        window.prompt = () => { promptCalls++; return null; };
        const origClick = HTMLInputElement.prototype.click;
        HTMLInputElement.prototype.click = function () {
          if (this.type === 'file') {
            filePickerCalls++;
            return;
          }
          return origClick.call(this);
        };

        // 1. Open real generated PDF
        const { PDFDocument, StandardFonts } = window.PDFLib;
        const pdfDoc = await PDFDocument.create();
        const page = pdfDoc.addPage([595, 842]);
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        page.drawText('Transport layer TCP congestion window and routing protocol analysis.', { x: 50, y: 740, size: 14, font });
        const bytes = await pdfDoc.save();
        await window.docly.openFileFromBytes('Test_Ribbon_PDF.pdf', bytes);
        await new Promise((r) => setTimeout(r, 700));

        // 2. Test Insert Tab buttons via real clicks
        document.querySelector('.ribbon-tab-btn[data-ribbon="insert"]').click();
        await new Promise((r) => setTimeout(r, 50));
        const insertPaneActive = document.getElementById('pane-insert').classList.contains('active');
        const tableDisabled = document.getElementById('btn-insert-table').disabled === true;

        document.getElementById('btn-insert-image').click();
        document.getElementById('btn-insert-shape').click();
        document.getElementById('btn-insert-comment').click();
        await new Promise((r) => setTimeout(r, 50));

        document.getElementById('btn-insert-link').click();
        await new Promise((r) => setTimeout(r, 50));
        const linkModal = document.getElementById('docly-input-modal');
        const linkModalOpen = Boolean(linkModal);
        if (linkModal) {
          const inp = linkModal.querySelector('input');
          inp.value = 'https://docly.local/notes';
          linkModal.querySelectorAll('button')[2].click(); // Insert Link
        }
        await new Promise((r) => setTimeout(r, 50));

        const hasShape = document.querySelectorAll('.annot-shape').length >= 1;
        const hasNote = document.querySelectorAll('.annot-sticky-note').length >= 1;
        const hasLink = document.querySelectorAll('.annot-link').length >= 1;

        // 3. Test Home Tab formatting on active PDF line
        document.querySelector('.ribbon-tab-btn[data-ribbon="home"]').click();
        const firstBlock = document.querySelector('.text-edit-block');
        if (firstBlock) firstBlock.click();
        await new Promise((r) => setTimeout(r, 50));
        document.getElementById('btn-bold').click();
        await new Promise((r) => setTimeout(r, 50));
        const boldApplied = firstBlock ? firstBlock.dataset.fontWeight === '700' : false;
        // Blur editor cleanly
        document.activeElement?.blur?.();
        await new Promise((r) => setTimeout(r, 50));

        // 4. Test Review Tab -> Word Count shows real PDF words > 0
        document.querySelector('.ribbon-tab-btn[data-ribbon="review"]').click();
        document.getElementById('btn-word-count').click();
        await new Promise((r) => setTimeout(r, 150));
        const wcWordsEl = document.getElementById('wc-words');
        const wcWords = wcWordsEl ? parseInt(wcWordsEl.textContent, 10) : 0;
        document.getElementById('docx-word-count-modal')?.remove();

        // 5. Test View Tab -> Dark Canvas & Page Layout
        document.querySelector('.ribbon-tab-btn[data-ribbon="view"]').click();
        document.getElementById('btn-view-darkmode').click();
        const darkCanvasOn = document.getElementById('editor-stage').classList.contains('dark-canvas');
        document.getElementById('btn-view-pagelayout').click();
        const twoPageOn = document.getElementById('pdf-pages-mount').classList.contains('two-page-spread');
        document.getElementById('btn-view-pagelayout').click(); // reset

        // 6. Test PDF Tools Tab -> Highlighter & Ink Pen
        document.querySelector('.ribbon-tab-btn[data-ribbon="pdf-tools"]').click();
        document.getElementById('btn-pdf-mode-highlight').click();
        await new Promise((r) => setTimeout(r, 40));
        const hlMode = window.docly.store.getState().activePdfTool === 'highlight';
        // Click a text block to highlight it
        const pageWrap = document.getElementById('pdf-page-1');
        const targetBlock = document.querySelector('.text-edit-block');
        if (targetBlock) {
          const r = targetBlock.getBoundingClientRect();
          targetBlock.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 }));
        }
        await new Promise((r) => setTimeout(r, 60));
        const hlCount = window.docly.study.getAllHighlights().length;

        document.getElementById('btn-pdf-mode-draw').click();
        await new Promise((r) => setTimeout(r, 40));
        const inkMode = window.docly.store.getState().activePdfTool === 'ink';
        if (pageWrap) {
          const pr = pageWrap.getBoundingClientRect();
          pageWrap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: pr.left + 30, clientY: pr.top + 30 }));
          window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, clientX: pr.left + 90, clientY: pr.top + 70 }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, clientX: pr.left + 90, clientY: pr.top + 70 }));
        }
        await new Promise((r) => setTimeout(r, 60));
        const inkStrokesCount = (window.docly.getActiveDocument()?.inkStrokes || []).length;

        // 7. Test AI & Plugins -> Summarize + Drawer Header Alignment
        document.querySelector('.ribbon-tab-btn[data-ribbon="ai-tools"]').click();
        document.getElementById('btn-ai-summarize').click();
        await new Promise((r) => setTimeout(r, 250));
        const aiDrawerOpen = !document.getElementById('editor-right-drawer').classList.contains('hidden');
        const aiBubbles = document.querySelectorAll('#ai-chat-stream .ai-bubble').length;
        const headerEl = document.querySelector('#editor-right-drawer .drawer-header');
        const titleEl = document.querySelector('#editor-right-drawer .drawer-title-group');
        const closeEl = document.getElementById('btn-close-right-drawer');
        const headerRect = headerEl ? headerEl.getBoundingClientRect() : null;
        const titleRect = titleEl ? titleEl.getBoundingClientRect() : null;
        const closeRect = closeEl ? closeEl.getBoundingClientRect() : null;
        const aiHeaderAligned = Boolean(
          headerRect && titleRect && closeRect &&
          headerRect.height <= 46 &&
          Math.abs(titleRect.top - closeRect.top) < 12 &&
          closeRect.left > titleRect.right
        );

        return {
          errors,
          promptCalls,
          insertPaneActive,
          tableDisabled,
          filePickerCalls,
          linkModalOpen,
          hasShape,
          hasNote,
          hasLink,
          boldApplied,
          wcWords,
          darkCanvasOn,
          twoPageOn,
          hlMode,
          hlCount,
          inkMode,
          inkStrokesCount,
          aiDrawerOpen,
          aiBubbles,
          aiHeaderAligned
        };
      })()
    `);

    report('1. Zero Uncaught Errors & Zero window.prompt Calls', res.errors.length === 0 && res.promptCalls === 0,
      `errors=${JSON.stringify(res.errors)}, prompts=${res.promptCalls}`);
    report('2. Insert Tab (Image picker, Shape, Note, Link modal)',
      res.insertPaneActive && res.tableDisabled && res.filePickerCalls >= 1 && res.hasShape && res.hasNote && res.linkModalOpen && res.hasLink,
      `picker=${res.filePickerCalls}, shape=${res.hasShape}, note=${res.hasNote}, link=${res.hasLink}`);
    report('3. Home Tab Formatting on Active PDF Line (Bold)', res.boldApplied, `bold=${res.boldApplied}`);
    report('4. Review Tab Word Count Extracts Real PDF Words', res.wcWords >= 5, `words=${res.wcWords}`);
    report('5. View Tab Dark Canvas & Page Layout Toggle', res.darkCanvasOn && res.twoPageOn,
      `dark=${res.darkCanvasOn}, spread=${res.twoPageOn}`);
    report('6. PDF Tools Tab Highlighter & Ink Drawing', res.hlMode && res.hlCount >= 1 && res.inkMode && res.inkStrokesCount >= 1,
      `highlights=${res.hlCount}, inkStrokes=${res.inkStrokesCount}`);
    report('7. AI & Plugins Summarize Streams Response & Clean Header', res.aiDrawerOpen && res.aiBubbles >= 2 && res.aiHeaderAligned,
      `drawerOpen=${res.aiDrawerOpen}, bubbles=${res.aiBubbles}, headerAligned=${res.aiHeaderAligned}`);

    const passed = results.filter((r) => r.passed).length;
    console.log(`\nPASSED: ${passed}/${results.length}`);
    process.exit(passed === results.length ? 0 : 1);
  } catch (err) {
    console.error('Test failed:', err);
    process.exit(1);
  }
});
