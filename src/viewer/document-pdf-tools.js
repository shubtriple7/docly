export function compareWords(left, right) {
  const before = left.match(/\S+/g) || [];
  const after = right.match(/\S+/g) || [];
  const length = Math.min(before.length, 1200);
  const width = Math.min(after.length, 1200);
  const matrix = Array.from({ length: length + 1 }, () => new Uint16Array(width + 1));
  for (let row = length - 1; row >= 0; row--) {
    for (let col = width - 1; col >= 0; col--) {
      matrix[row][col] = before[row] === after[col] ? matrix[row + 1][col + 1] + 1 :
        Math.max(matrix[row + 1][col], matrix[row][col + 1]);
    }
  }
  const result = { before: [], after: [], truncated: before.length > length || after.length > width };
  let row = 0;
  let col = 0;
  while (row < length || col < width) {
    if (row < length && col < width && before[row] === after[col]) {
      result.before.push({ text: before[row++], changed: false });
      result.after.push({ text: after[col++], changed: false });
    } else if (row < length && (col === width || matrix[row + 1][col] >= matrix[row][col + 1])) {
      result.before.push({ text: before[row++], changed: true });
    } else {
      result.after.push({ text: after[col++], changed: true });
    }
  }
  return result;
}

const maximumFileBytes = 128 * 1024 * 1024;

export async function readPdfFile(file) {
  if (file.size > maximumFileBytes) throw new Error(file.name + ' exceeds the 128 MB per-file limit.');
  return new Uint8Array(await file.arrayBuffer());
}

export function openPdf(bytes) {
  return window.pdfjsLib.getDocument({ data: bytes.slice() });
}

export async function pdfText(page) {
  const { items } = await page.getTextContent();
  return items.map((item) => item.str || '').join(' ').replace(/\s+/g, ' ').trim();
}

export async function renderPdfCanvas(page, maxDimension = 1200) {
  const original = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(2, maxDimension / Math.max(original.width, original.height)) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return { canvas, viewport };
}

export async function pdfHasImages(page) {
  const { fnArray } = await page.getOperatorList();
  const operations = window.pdfjsLib.OPS;
  const imageOperations = [operations.paintImageXObject, operations.paintInlineImageXObject,
    operations.paintImageMaskXObject, operations.paintImageXObjectRepeat, operations.paintInlineImageXObjectGroup,
    operations.paintImageMaskXObjectGroup, operations.paintImageMaskXObjectRepeat];
  return fnArray.some((operation) => imageOperations.includes(operation));
}

export async function startOfflineOcr(logger) {
  const tesseract = window.Tesseract || (await import('../../node_modules/tesseract.js/dist/tesseract.esm.min.js')).default;
  return tesseract.createWorker('eng', 1, {
    workerPath: './assets/tesseract/worker.min.js',
    corePath: './assets/tesseract/tesseract-core.wasm.js',
    langPath: './assets/tesseract',
    gzip: true,
    ...(logger ? { logger } : {})
  });
}

export async function searchablePageText(page, getWorker) {
  const text = await pdfText(page);
  if (text || !getWorker || !(await pdfHasImages(page))) return text;
  const { canvas } = await renderPdfCanvas(page, 1800);
  try {
    const result = await (await getWorker()).recognize(canvas);
    return (result.data.text || '').replace(/\s+/g, ' ').trim();
  } finally {
    canvas.width = 0;
  }
}

export async function searchPdfFiles(files, query, { getWorker, signal, onProgress } = {}) {
  const target = query.toLowerCase().replace(/\s+/g, ' ').trim();
  const matches = [];
  const failures = [];
  if (!target) return { matches, failures };
  for (const [index, file] of files.entries()) {
    signal?.throwIfAborted();
    onProgress?.(file, index);
    let task;
    try {
      task = openPdf(await readPdfFile(file));
      const pdf = await task.promise;
      for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
        signal?.throwIfAborted();
        const page = await pdf.getPage(pageNum);
        const text = await searchablePageText(page, getWorker);
        const position = text.toLowerCase().indexOf(target);
        if (position < 0) continue;
        matches.push({ file, pageNum, excerpt: text.slice(Math.max(0, position - 55), position + target.length + 90) });
        if (matches.length >= 250) return { matches, failures };
      }
    } catch {
      if (signal?.aborted) throw signal.reason;
      failures.push(file.webkitRelativePath || file.name);
    } finally {
      if (task) await task.destroy().catch(() => {});
    }
  }
  return { matches, failures };
}

export async function transformPdfs(operation, files, { getWorker, signal, onProgress } = {}) {
  if (!['merge', 'rotate', 'compress', 'ocr'].includes(operation)) throw new Error('Choose a PDF operation.');
  if (files.reduce((size, file) => size + file.size, 0) > 256 * 1024 * 1024) {
    throw new Error('Choose at most 256 MB of PDFs per batch.');
  }
  const { PDFDocument, StandardFonts, degrees } = window.PDFLib;
  const merged = operation === 'merge' ? await PDFDocument.create() : null;
  const output = [];
  for (const [index, file] of files.entries()) {
    signal?.throwIfAborted();
    onProgress?.(file, index);
    const bytes = await readPdfFile(file);
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    if (merged) {
      for (const page of await merged.copyPages(pdf, pdf.getPageIndices())) merged.addPage(page);
      continue;
    }
    if (operation === 'rotate') {
      for (const page of pdf.getPages()) page.setRotation(degrees((page.getRotation().angle + 90) % 360));
    } else if (operation === 'ocr') {
      const task = openPdf(bytes);
      try {
        const source = await task.promise;
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const supported = new Set(font.getCharacterSet());
        for (let pageNum = 1; pageNum <= source.numPages; pageNum++) {
          signal?.throwIfAborted();
          const page = await source.getPage(pageNum);
          if (await pdfText(page) || !(await pdfHasImages(page))) continue;
          const { canvas, viewport } = await renderPdfCanvas(page, 1800);
          try {
            const { data } = await (await getWorker()).recognize(canvas, {}, { text: true, blocks: true });
            const lines = data.lines || (data.blocks || []).flatMap((block) =>
              (block.paragraphs || []).flatMap((paragraph) => paragraph.lines || []));
            for (const { text, bbox } of lines) {
              const plain = [...text.trim()].filter((character) => supported.has(character.codePointAt(0))).join('');
              if (!bbox || !plain) continue;
              const [x, y] = viewport.convertToPdfPoint(bbox.x0, bbox.y1);
              const [right, endY] = viewport.convertToPdfPoint(bbox.x1, bbox.y1);
              const angle = Math.atan2(endY - y, right - x) * 180 / Math.PI;
              const size = Math.min(Math.max(1, (bbox.y1 - bbox.y0) / viewport.scale),
                Math.hypot(right - x, endY - y) / font.widthOfTextAtSize(plain, 1));
              if (size > 0) pdf.getPage(pageNum - 1).drawText(plain, { x, y, size, font, opacity: 0, rotate: degrees(angle) });
            }
          } finally { canvas.width = 0; }
        }
      } finally { await task.destroy().catch(() => {}); }
    }
    const saved = await pdf.save({ useObjectStreams: true });
    output.push(operation === 'compress' && saved.length > bytes.length ? bytes : saved);
  }
  if (merged) output.push(await merged.save({ useObjectStreams: true }));
  return output;
}
