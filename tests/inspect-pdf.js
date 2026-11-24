const { fixtureBytes } = require('./pdf-fixtures');
const { app } = require('electron');


app.whenReady().then(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  async function inspect(kind) {
    console.log('\n=== Inspecting:', kind, '===');
    const data = await fixtureBytes(kind);
    const doc = await pdfjs.getDocument({ data }).promise;
    const page = await doc.getPage(1);
    await page.getOperatorList();
    const textContent = await page.getTextContent();

    // Check commonObjs keys
    console.log('commonObjs has:');
    const fontNames = new Set(textContent.items.map((it) => it.fontName));
    for (const fn of fontNames) {
      if (page.commonObjs.has(fn)) {
        const obj = page.commonObjs.get(fn);
        console.log(
          `  ${fn} -> name: "${obj.name}", loadedName: "${obj.loadedName}", bold: ${obj.bold}, italic: ${obj.italic}, type: ${obj.type}, serif: ${obj.serif}, monospace: ${obj.monospace}`
        );
      } else {
        console.log(`  ${fn} -> NOT in commonObjs`);
      }
    }
  }

  try {
    await inspect('dark');
    await inspect('serif');
  } catch (err) {
    console.error(err);
  }
  app.quit();
});
