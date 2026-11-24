const fs = require('fs');

(async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(fs.readFileSync('C:/Users/gamin/Downloads/Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf'));
  const doc = await pdfjs.getDocument({ data }).promise;
  const page = await doc.getPage(1);
  const textContent = await page.getTextContent();
  textContent.items.forEach((item, idx) => {
    if (item.str.includes('Layer')) {
      console.log(idx, 'str:', JSON.stringify(item.str), 'transform:', item.transform);
    }
  });
})();
