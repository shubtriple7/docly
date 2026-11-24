const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { app, BrowserWindow } = require('electron');

app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'docly-regression-')));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadFile(path.join(__dirname, '..', 'index.html'));
  const probe = async function(){const grid=window.docly.sheetGrid;grid.setCellValue('A1','2');grid.setCellValue('A2','3');grid.setCellValue('A3','7');grid.setCellValue('B1','12 apples');const expressions=['=A2^3','=$A$3+1','=1/0','=SUM(B1:B1)','=UNKNOWN(1)','=IF(A1>1,"yes","no")'];return expressions.map(x=>grid.evaluateFormula(x));};
  const result = await win.webContents.executeJavaScript('(' + probe.toString() + ')()');
  assert.deepEqual(result, [27,8,"#DIV/0!",0,"#NAME?","yes"]);
  console.log('PASS CALC-01');
  app.exit(0);
}).catch((error) => {
  console.error(error);
  app.exit(1);
});
