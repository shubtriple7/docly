/**
 * Docly PDF Recovery & Salvage Engine
 * Recovers corrupted PDFs by:
 * 1. Scanning raw bytes for valid objects (`obj...endobj`)
 * 2. Parsing object types (/Catalog, /Pages, /Page, /Font, etc.)
 * 3. Rebuilding the Pages tree if corrupted or missing
 * 4. Generating a fresh, mathematically exact xref table and trailer
 */

export function repairCorruptedPdf(pdfBytes) {
  const buf = pdfBytes instanceof Uint8Array ? Buffer.from(pdfBytes) : Buffer.from(pdfBytes, 'binary');
  const str = buf.toString('binary');

  // Extract all valid objects
  const objRegex = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)\bendobj/g;
  let match;
  const objects = new Map();
  const pageObjs = [];
  let _catalogObjNum = null;
  let _pagesObjNum = null;

  while ((match = objRegex.exec(str)) !== null) {
    const num = parseInt(match[1], 10);
    const gen = parseInt(match[2], 10);
    const body = match[3];
    objects.set(num, { gen, body });

    if (body.includes('/Type /Catalog') || body.includes('/Type/Catalog')) {
      _catalogObjNum = num;
    }
    if (body.includes('/Type /Pages') || body.includes('/Type/Pages')) {
      _pagesObjNum = num;
    }
    if (
      body.includes('/Type /Page\b') ||
      body.includes('/Type/Page\b') ||
      body.includes('/Type /Page ') ||
      body.includes('/Type /Page/') ||
      body.includes('/Type /Page\r') ||
      body.includes('/Type /Page\n')
    ) {
      pageObjs.push(num);
    }
  }

  if (pageObjs.length === 0 && objects.size === 0) {
    throw new Error('No salvageable PDF objects found in file.');
  }

  // Determine highest existing object number
  let maxNum = 0;
  for (const n of objects.keys()) {
    if (n > maxNum) maxNum = n;
  }
  let newObjNum = maxNum + 1;
  const salvagedObjects = new Map(objects);

  const rootPagesNum = newObjNum++;
  const rootCatalogNum = newObjNum++;

  // Synthesize or update Pages object
  const kidsStr = pageObjs.map((p) => `${p} 0 R`).join(' ');
  const pagesBody = `\n<< /Type /Pages /Kids [${kidsStr}] /Count ${pageObjs.length} >>\n`;
  salvagedObjects.set(rootPagesNum, { gen: 0, body: pagesBody });

  // Update each page's /Parent reference to rootPagesNum
  for (const pageNum of pageObjs) {
    const pObj = salvagedObjects.get(pageNum);
    let updatedBody = pObj.body;
    if (updatedBody.includes('/Parent')) {
      updatedBody = updatedBody.replace(/\/Parent\s+\d+\s+\d+\s+R/, `/Parent ${rootPagesNum} 0 R`);
    } else {
      updatedBody = updatedBody.replace(/<<\s*/, `<< /Parent ${rootPagesNum} 0 R `);
    }
    salvagedObjects.set(pageNum, { gen: pObj.gen, body: updatedBody });
  }

  // Create clean Catalog
  const catalogBody = `\n<< /Type /Catalog /Pages ${rootPagesNum} 0 R >>\n`;
  salvagedObjects.set(rootCatalogNum, { gen: 0, body: catalogBody });

  // Reconstruct the PDF byte stream with rebuilt xref table
  let out = '%PDF-1.4\n';
  const offsets = new Map();

  const sortedObjNums = Array.from(salvagedObjects.keys()).sort((a, b) => a - b);
  for (const num of sortedObjNums) {
    const obj = salvagedObjects.get(num);
    offsets.set(num, out.length);
    out += `${num} ${obj.gen} obj${obj.body}endobj\n`;
  }

  const startxref = out.length;
  const totalObjs = Math.max(...sortedObjNums);
  out += `xref\n0 ${totalObjs + 1}\n0000000000 65535 f \n`;

  for (let i = 1; i <= totalObjs; i++) {
    if (offsets.has(i)) {
      out += String(offsets.get(i)).padStart(10, '0') + ' 00000 n \n';
    } else {
      out += '0000000000 65535 f \n';
    }
  }

  out += `trailer\n<< /Size ${totalObjs + 1} /Root ${rootCatalogNum} 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;

  const repairedBuf = Buffer.from(out, 'binary');
  const repairedBytes = new Uint8Array(repairedBuf);

  return {
    repairedBytes,
    salvagedPages: pageObjs.length,
    recoveredObjects: salvagedObjects.size,
    rootCatalogNum
  };
}
