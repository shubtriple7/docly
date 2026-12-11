const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

const root = path.join(__dirname, '..', 'dist', 'overnight');
fs.mkdirSync(root, { recursive: true });
app.setPath('userData', fs.mkdtempSync(path.join(root, 'release-probe-')));
app.commandLine.appendSwitch('disable-background-networking');

app.whenReady().then(async () => {
  const window = new BrowserWindow({
    width: 960,
    height: 640,
    show: false,
    webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false }
  });
  const contents = window.webContents;
  contents.on('paint', () => {});
  await window.loadFile(path.join(__dirname, '..', 'index.html'));
  const execute = (probe) => contents.executeJavaScript('(' + probe.toString() + ')()');

  await contents.debugger.attach('1.3');
  const { nodes } = await contents.debugger.sendCommand('Accessibility.getFullAXTree');
  const buttons = nodes.filter((node) => !node.ignored && node.role?.value === 'button');
  const unnamed = buttons.filter((node) => !node.name?.value).length;
  assert.ok(buttons.length > 0);
  assert.equal(unnamed, 0);
  const focus = [];
  for (let n = 0; n < 12; n++) {
    await contents.debugger.sendCommand('Input.dispatchKeyEvent', {
      type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9
    });
    await contents.debugger.sendCommand('Input.dispatchKeyEvent', {
      type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9
    });
    focus.push(await execute(() => ({
      tag: document.activeElement.tagName,
      id: document.activeElement.id,
      label: document.activeElement.getAttribute('aria-label') || document.activeElement.textContent.trim().slice(0, 80),
      focusVisible: document.activeElement.matches(':focus-visible')
    })));
  }
  const distinct = new Set(focus.map(({ id, label }) => id + ' ' + label)).size;
  assert.ok(distinct >= 5);
  const activeStops = focus.filter((entry) => entry.tag !== 'BODY');
  assert.ok(activeStops.length >= 8);
  assert.ok(activeStops.every((entry) => entry.focusVisible), JSON.stringify(focus));
  contents.debugger.detach();
  console.log(JSON.stringify({ gate: 'hub-accessibility', buttons: buttons.length, unnamed, tabStops: focus.length, distinct }));

  const readMemory = () => Object.fromEntries(app.getAppMetrics()
    .filter((entry) => ['Tab', 'GPU'].includes(entry.type))
    .map((entry) => [entry.type, entry.memory.workingSetSize]));
  const peaks = readMemory();
  const sample = () => {
    for (const [type, kib] of Object.entries(readMemory())) peaks[type] = Math.max(kib, peaks[type] || 0);
  };
  const timer = setInterval(sample, 200);
  let performance;
  try {
    performance = await execute(async () => {
      const docly = window.docly;
      const pdf = await PDFLib.PDFDocument.create();
      for (let i = 0; i < 200; i++) pdf.addPage().drawText('Performance fixture page ' + (i + 1));
      const bytes = await pdf.save();
      const started = globalThis.performance.now();
      const opened = await docly.openFileFromBytes('performance.pdf', bytes);
      const firstCanvas = document.querySelector('#pdf-page-1 canvas');
      if (!opened || !firstCanvas || !firstCanvas.width) throw new Error('First PDF page did not render');
      const firstCanvasMs = globalThis.performance.now() - started;
      const frames = [];
      let last;
      for (let i = 0; i < 120; i++) {
        const time = await new Promise((resolve) => requestAnimationFrame(resolve));
        if (last !== undefined) frames.push(time - last);
        last = time;
        if (i % 12 === 0) document.getElementById('pdf-page-' + (1 + i)).scrollIntoView();
      }
      frames.sort((a, b) => a - b);
      const canvasCount = document.querySelectorAll('.pdf-page-sheet canvas').length;
      const wrappers = document.querySelectorAll('.pdf-page-sheet').length;
      docly.tabManager.closeDocument(opened.id);
      return {
        firstCanvasMs: Math.round(firstCanvasMs),
        p95FrameMs: frames[Math.floor(frames.length * 0.95)],
        wrappers,
        canvasCount,
        canvasesAfterClose: document.querySelectorAll('.pdf-page-sheet canvas').length
      };
    });
  } finally {
    clearInterval(timer);
    sample();
  }
  assert.equal(performance.wrappers, 200);
  assert.equal(performance.canvasesAfterClose, 0);
  assert.ok(performance.firstCanvasMs < 3000, 'Synthetic PDF exceeded the 3-second first-canvas budget');
  console.log(JSON.stringify({ gate: '200-page-pdf', ...performance, peakKiB: peaks }));
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
