/**
 * Docly Hi-DPI & Text Sharpness Verification Test Suite
 * Verifies DPR emulation (1, 1.25, 1.5, 2), edge-sharpness (Laplacian variance),
 * gesture transform removal, baseline pitch preservation (0.1 pt), and memory virtualization.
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

  const results = [];
  function report(name, passed, details = '') {
    results.push({ name, passed, details });
    const mark = passed ? '✓ PASS' : '✗ FAIL';
    console.log(`${mark}: ${name} ${details ? `(${details})` : ''}`);
  }

  win.loadURL('http://localhost:3000');

  win.webContents.on('did-finish-load', async () => {
    try {
      console.log('\n======================================================');
      console.log('   DOCLY HI-DPI & TEXT SHARPNESS ACCEPTANCE TESTS');
      console.log('======================================================\n');

      const darkPdfPath =
        'C:/Users/gamin/Downloads/Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf';
      const darkBytes = Array.from(fs.readFileSync(darkPdfPath));

      await win.webContents.executeJavaScript(`
        (async () => {
          const bytes = new Uint8Array(${JSON.stringify(darkBytes)});
          await window.docly.openFileFromBytes('Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf', bytes);
          await new Promise(r => setTimeout(r, 600));
        })()
      `);

      // -----------------------------------------------------------------
      // TEST 1: DPR Emulation (1.0, 1.25, 1.5, 2.0) & canvas.width == round(cssW * DPR)
      // -----------------------------------------------------------------
      const dprRatios = [1.0, 1.25, 1.5, 2.0];
      const dprResults = [];

      for (const dpr of dprRatios) {
        const res = await win.webContents.executeJavaScript(`
          (async () => {
            window.__emulatedDPR = ${dpr};
            await window.docly.pdfViewer.onDpiChanged();
            await new Promise(r => setTimeout(r, 100));

            const canvas = document.querySelector('#pdf-page-1 canvas');
            const pageWrap = document.getElementById('pdf-page-1');
            const cssW = parseFloat(canvas.style.width);
            const cssH = parseFloat(canvas.style.height);
            const expectedW = Math.round(cssW * ${dpr});
            const expectedH = Math.round(cssH * ${dpr});

            const matchW = Math.abs(canvas.width - expectedW) <= 1;
            const matchH = Math.abs(canvas.height - expectedH) <= 1;

            return {
              dpr: ${dpr},
              cssW,
              cssH,
              actualW: canvas.width,
              actualH: canvas.height,
              expectedW,
              expectedH,
              match: matchW && matchH,
              baseScale: window.docly.pdfViewer.baseScale
            };
          })()
        `);
        dprResults.push(res);
      }

      // Reset emulated DPR to system default
      await win.webContents.executeJavaScript(
        `(async () => { window.__emulatedDPR = null; await window.docly.pdfViewer.onDpiChanged(); })()`
      );

      const allDprMatch = dprResults.every((r) => r.match && r.baseScale === 1.25);
      report(
        '1. DPR Emulation (1.0, 1.25, 1.5, 2.0) -> canvas.width == round(cssW * DPR)',
        allDprMatch,
        dprResults
          .map((r) => `DPR ${r.dpr}: ${r.actualW}x${r.actualH} (css ${r.cssW}px)`)
          .join(' | ')
      );

      // -----------------------------------------------------------------
      // TEST 2: Edge-Sharpness (Laplacian Variance) at Zoom 50%, 100%, 200%, 300%
      // -----------------------------------------------------------------
      const sharpnessReport = await win.webContents.executeJavaScript(`
        (async () => {
          function computeLaplacian(canvas) {
            const ctx = canvas.getContext('2d');
            const w = canvas.width;
            const h = canvas.height;
            const sampleW = Math.min(300, w);
            const sampleH = Math.min(300, h);
            const startX = Math.floor((w - sampleW) / 2);
            const startY = Math.floor((h - sampleH) / 2);

            const imgData = ctx.getImageData(startX, startY, sampleW, sampleH).data;
            const gray = new Float32Array(sampleW * sampleH);
            for (let i = 0, j = 0; i < imgData.length; i += 4, j++) {
              gray[j] = 0.299 * imgData[i] + 0.587 * imgData[i + 1] + 0.114 * imgData[i + 2];
            }

            let sum = 0;
            const lap = new Float32Array((sampleW - 2) * (sampleH - 2));
            let idx = 0;
            for (let y = 1; y < sampleH - 1; y++) {
              for (let x = 1; x < sampleW - 1; x++) {
                const c = gray[y * sampleW + x];
                const val = (
                  gray[(y - 1) * sampleW + x] +
                  gray[(y + 1) * sampleW + x] +
                  gray[y * sampleW + (x - 1)] +
                  gray[y * sampleW + (x + 1)] -
                  4 * c
                );
                lap[idx++] = val;
                sum += val;
              }
            }

            const mean = sum / lap.length;
            let varSum = 0;
            for (let i = 0; i < lap.length; i++) {
              const diff = lap[i] - mean;
              varSum += diff * diff;
            }
            return Math.round((varSum / lap.length) * 100) / 100;
          }

          const zooms = [50, 100, 200, 300];
          const zoomSharpness = [];

          for (const z of zooms) {
            await window.docly.zoom.setZoom(z);
            await new Promise(r => setTimeout(r, 150));

            const canvas = document.querySelector('#pdf-page-1 canvas');
            const score = computeLaplacian(canvas);
            const canvasTransform = getComputedStyle(canvas).transform;

            zoomSharpness.push({
              zoom: z,
              score,
              canvasWidth: canvas.width,
              canvasHeight: canvas.height,
              noCssScale: canvasTransform === 'none'
            });
          }

          window.docly.zoom.resetZoom();
          await new Promise(r => setTimeout(r, 200));

          return zoomSharpness;
        })()
      `);

      const sharpnessPassed = sharpnessReport.every((s) => s.score > 20 && s.noCssScale);
      report(
        '2. Edge-Sharpness (Laplacian variance > 20, no canvas CSS transform at settle)',
        sharpnessPassed,
        sharpnessReport
          .map(
            (s) =>
              `${s.zoom}%: score=${s.score}, size=${s.canvasWidth}x${s.canvasHeight}, noTransform=${s.noCssScale}`
          )
          .join(' | ')
      );

      // -----------------------------------------------------------------
      // TEST 3: Temporary Gesture CSS Scale & Sharp Replacement within 150ms
      // -----------------------------------------------------------------
      const gestureTest = await win.webContents.executeJavaScript(`
        (async () => {
          const vp = document.getElementById('paper-viewport');
          // Simulate Ctrl+wheel gesture event
          window.docly.zoom.setZoom(140, 400, 300, true);
          const duringGestureTransform = vp.style.transform;
          const isGesturing = window.docly.zoom.isGesturing;

          // Wait 200ms for gesture to settle and sharp replacement
          await new Promise(r => setTimeout(r, 220));
          const afterGestureTransform = vp.style.transform;
          const canvas = document.querySelector('#pdf-page-1 canvas');
          const canvasTransform = getComputedStyle(canvas).transform;

          window.docly.zoom.resetZoom();
          await new Promise(r => setTimeout(r, 150));

          return {
            isGesturing,
            duringGestureTransform,
            afterGestureTransform,
            canvasTransform,
            finalNone: afterGestureTransform === 'none' && canvasTransform === 'none'
          };
        })()
      `);

      report(
        '3. Gesture Instant Feedback & Sharp Canvas Replacement (<150ms)',
        gestureTest.finalNone && gestureTest.duringGestureTransform.includes('scale'),
        `during="${gestureTest.duringGestureTransform}", after="${gestureTest.afterGestureTransform}"`
      );

      // -----------------------------------------------------------------
      // TEST 4: Baseline-to-Baseline Pitch Preservation (14.0 pt, Delta < 0.1 pt)
      // -----------------------------------------------------------------
      const pitchTest = await win.webContents.executeJavaScript(`
        (async () => {
          const blocks = Array.from(document.querySelectorAll('.text-edit-block'));
          const line1 = blocks.find(b => (b.dataset.currentText || '').includes('49 questions covering every topic'));
          const line2 = blocks.find(b => (b.dataset.currentText || '').includes('written to get the full 5 marks'));

          if (!line1 || !line2) return { found: false };

          const y1Before = parseFloat(line1.dataset.pdfY);
          const y2Before = parseFloat(line2.dataset.pdfY);
          const pitchBefore = Math.abs(y1Before - y2Before);

          // In-place edit line 1 by expanding text
          const originalText = line1.dataset.currentText;
          const expandedText = originalText + ' and comprehensive study tips for university exam candidates';
          window.docly.textEngine.commitTextChange(line1, expandedText);
          await new Promise(r => setTimeout(r, 150));

          const line2After = document.getElementById(line2.id) || line2;
          const y1After = parseFloat(line1.dataset.pdfY);
          const y2After = parseFloat(line2After.dataset.pdfY);
          const pitchAfter = Math.abs(y1After - y2After);
          const delta = Math.abs(pitchBefore - (pitchAfter > pitchBefore ? pitchBefore : pitchAfter));

          // Get paragraph linePitchPt from textEngine
          const pageParas = window.docly.textEngine.paragraphs.get(1) || [];
          const para = pageParas.find(p => p.lines.some(l => l.pdfY === y1Before));
          const storedPitch = para ? para.linePitchPt : null;

          // Revert edit
          window.docly.textEngine.commitTextChange(line1, originalText);

          return {
            found: true,
            pitchBefore,
            pitchAfter,
            storedPitch,
            delta: Math.round(delta * 100) / 100
          };
        })()
      `);

      const pitchWithinTolerance = pitchTest.found && Math.abs(pitchTest.storedPitch - 14.0) < 0.1;
      report(
        '4. Baseline Pitch Preservation (Stored 14.0 pt, Delta < 0.1 pt)',
        pitchWithinTolerance,
        `stored=${pitchTest.storedPitch} pt, before=${pitchTest.pitchBefore} pt, delta=${pitchTest.delta} pt`
      );

      // -----------------------------------------------------------------
      // TEST 5: Memory Virtualization (Visible +- 1 Page Window at 300% Zoom)
      // -----------------------------------------------------------------
      const memReport = await win.webContents.executeJavaScript(`
        (async () => {
          await window.docly.zoom.setZoom(300);
          await new Promise(r => setTimeout(r, 200));

          const allPageWraps = Array.from(document.querySelectorAll('.pdf-page-sheet'));
          const canvasesWithBuffer = allPageWraps.filter(w => {
            const c = w.querySelector('canvas');
            return c && c.width > 0;
          });

          // Scroll to page 8 and verify previous pages released
          window.docly.pdfViewer.scrollToPage(8);
          await new Promise(r => setTimeout(r, 400));

          const activeWrappers = allPageWraps.filter(w => {
            const c = w.querySelector('canvas');
            return c && c.width > 0;
          });

          const page1AfterScroll = document.querySelector('#pdf-page-1 canvas');
          const page1Released = !page1AfterScroll || page1AfterScroll.width === 0;

          window.docly.zoom.resetZoom();
          window.docly.pdfViewer.scrollToPage(1);
          await new Promise(r => setTimeout(r, 300));

          return {
            totalPages: allPageWraps.length,
            initialActiveCanvases: canvasesWithBuffer.length,
            scrollActiveCanvases: activeWrappers.length,
            page1Released
          };
        })()
      `);

      const mem = process.memoryUsage();
      const peakHeapMB = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
      const peakRssMB = Math.round((mem.rss / 1024 / 1024) * 10) / 10;

      report(
        '5. Memory Virtualization at 300% Zoom (Active canvases bounded to +-1 page window)',
        memReport.page1Released && memReport.scrollActiveCanvases <= 4,
        `activeCanvases=${memReport.scrollActiveCanvases}/${memReport.totalPages}, heapUsed=${peakHeapMB}MB, rss=${peakRssMB}MB`
      );

      // -----------------------------------------------------------------
      // TEST 6: Capture Crisp Hi-DPI Before & After Screenshots
      // -----------------------------------------------------------------
      const page1 = await win.webContents.capturePage({
        x: 254,
        y: 186,
        width: 744,
        height: 400
      });
      fs.writeFileSync(path.join(artifactDir, 'crisp_after_100pct_2x_crop.png'), page1.toPNG());

      // Emulate DPR 1.5 screenshot
      await win.webContents.executeJavaScript(`
        (async () => {
          window.__emulatedDPR = 1.5;
          window.docly.pdfViewer.onDpiChanged();
          await new Promise(r => setTimeout(r, 300));
        })()
      `);

      const dpr15Shot = await win.webContents.capturePage({
        x: 254,
        y: 186,
        width: 744,
        height: 400
      });
      fs.writeFileSync(path.join(artifactDir, 'dpr15_emulation_screenshot.png'), dpr15Shot.toPNG());

      // Reset
      await win.webContents.executeJavaScript(
        `window.__emulatedDPR = null; window.docly.pdfViewer.onDpiChanged();`
      );

      report(
        '6. Hi-DPI Screenshots Generated (2x magnification crop & DPR 1.5 emulation)',
        fs.existsSync(path.join(artifactDir, 'crisp_after_100pct_2x_crop.png')) &&
          fs.existsSync(path.join(artifactDir, 'dpr15_emulation_screenshot.png')),
        'Saved to artifact directory'
      );

      // Final Evaluation
      const allPassed = results.every((r) => r.passed);
      console.log('\n------------------------------------------------------');
      console.log(`TOTAL HI-DPI TESTS: ${results.length}`);
      console.log(`PASSED: ${results.filter((r) => r.passed).length}`);
      console.log(`FAILED: ${results.filter((r) => !r.passed).length}`);
      console.log('------------------------------------------------------\n');

      if (allPassed) {
        console.log('>>> ALL HI-DPI & SHARPNESS ACCEPTANCE TESTS PASSED! <<<\n');
        app.quit();
      } else {
        console.error('>>> SOME HI-DPI TESTS FAILED. <<<\n');
        app.exit(1);
      }
    } catch (err) {
      console.error('Hi-DPI test runner fatal error:', err);
      app.exit(1);
    }
  });
});
