import { draftDigest, draftNamespace, draftPart } from './draft-metadata.js';

const xmlLimit = 8 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function readOfficePreview(bytes, format, allowEditable = false) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const invalid = () => new Error('Invalid or unsupported Office package');
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (view.getUint32(end, true) === 0x06054b50 &&
        end + 22 + view.getUint16(end + 20, true) === bytes.length) break;
  }
  if (end < Math.max(0, bytes.length - 65557) || view.getUint32(end + 4, true) !== 0) throw invalid();
  const count = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  if (!count || count > 12000 || start + view.getUint32(end + 12, true) !== end) throw invalid();

  const entries = new Map();
  let cursor = start;
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > end || view.getUint32(cursor, true) !== 0x02014b50) throw invalid();
    const nameLength = view.getUint16(cursor + 28, true);
    const next = cursor + 46 + nameLength + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
    if (next > end) throw invalid();
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    if (entries.has(name)) throw invalid();
    entries.set(name, cursor);
    cursor = next;
  }
  if (cursor !== end) throw invalid();

  async function readPart(name) {
    const entry = entries.get(name);
    if (entry === undefined) throw invalid();
    const method = view.getUint16(entry + 10, true);
    const length = view.getUint32(entry + 20, true);
    const expanded = view.getUint32(entry + 24, true);
    const local = view.getUint32(entry + 42, true);
    if (expanded > xmlLimit || (view.getUint16(entry + 8, true) & 1) ||
        local + 30 > start || view.getUint32(local, true) !== 0x04034b50) throw invalid();
    const localNameLength = view.getUint16(local + 26, true);
    const dataStart = local + 30 + localNameLength + view.getUint16(local + 28, true);
    if (dataStart + length > start ||
        decoder.decode(bytes.subarray(local + 30, local + 30 + localNameLength)) !== name) throw invalid();
    let data = bytes.subarray(dataStart, dataStart + length);
    if (method === 8) {
      const reader = new Blob([data]).stream().pipeThrough(new globalThis.DecompressionStream('deflate-raw')).getReader();
      data = new Uint8Array(expanded);
      let position = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (position + value.length > expanded) throw invalid();
          data.set(value, position);
          position += value.length;
        }
        if (position !== expanded) throw invalid();
      } finally {
        await reader.cancel();
      }
    } else if (method !== 0 || length !== expanded) {
      throw invalid();
    }
    return decoder.decode(data);
  }

  async function readXml(name) {
    const xml = await readPart(name);
    if (/<!DOCTYPE/i.test(xml)) throw invalid();
    const parsed = new globalThis.DOMParser().parseFromString(xml, 'application/xml');
    if (parsed.querySelector('parsererror')) throw invalid();
    return parsed;
  }

  const mainParts = {
    docx: ['word/document.xml', 'wordprocessingml.document', 'document'],
    xlsx: ['xl/workbook.xml', 'spreadsheetml.sheet', 'workbook'],
    pptx: ['ppt/presentation.xml', 'presentationml.presentation', 'presentation']
  };
  const [part, contentType, root] = mainParts[format];
  const types = await readXml('[Content_Types].xml');
  if (!Array.from(types.getElementsByTagNameNS('*', 'Override')).some((entry) =>
    entry.getAttribute('PartName') === '/' + part &&
    entry.getAttribute('ContentType') === 'application/vnd.openxmlformats-officedocument.' + contentType + '.main+xml'
  )) throw invalid();
  const doc = await readXml(part);
  if (doc.documentElement.localName !== root) throw invalid();
  if (allowEditable && format !== 'pptx' && entries.has(draftPart)) {
    try {
      const metadata = (await readXml(draftPart)).documentElement;
      const required = ['[Content_Types].xml', '_rels/.rels', part];
      if (format === 'xlsx') required.push('xl/_rels/workbook.xml.rels', 'xl/worksheets/sheet1.xml');
      if (entries.size === required.length + 1 && metadata.namespaceURI === draftNamespace) {
        const source = Object.fromEntries(await Promise.all(required.map(async (name) => [name, await readPart(name)])));
        if (await draftDigest(source) === metadata.getAttribute('digest')) {
          const draft = JSON.parse(metadata.textContent);
          if (format === 'docx' && typeof draft?.content === 'string') return { content: draft.content };
          if (format === 'xlsx') return { sheetState: draft?.sheetState };
        }
      }
    } catch {
      // An unknown or changed package opens in the normal read-only preview.
    }
  }
  if (format === 'xlsx') {
    const names = Array.from(doc.getElementsByTagNameNS('*', 'sheet'), (sheet) => sheet.getAttribute('name'));
    // Docly creates single-sheet files with a conventional worksheet part.
    // Preserve the sheet-name preview for workbooks with different layouts.
    if (names.length === 1 && entries.has('xl/worksheets/sheet1.xml')) {
      try {
        const sheet = await readXml('xl/worksheets/sheet1.xml');
        for (const cell of sheet.getElementsByTagNameNS('*', 'c')) {
          const formula = cell.getElementsByTagNameNS('*', 'f')[0]?.textContent;
          const text = cell.getElementsByTagNameNS('*', 't')[0]?.textContent;
          const number = cell.getAttribute('t') !== 's' ? cell.getElementsByTagNameNS('*', 'v')[0]?.textContent : '';
          const value = formula ? '=' + formula : text ?? number;
          if (value) names.push(cell.getAttribute('r') + '  ' + value);
          if (names.length >= 501) break;
        }
      } catch {
        // Optional preview data does not affect the original package bytes.
      }
    }
    return names.join('\n').slice(0, 200000);
  }
  if (format === 'pptx') {
    const slides = doc.getElementsByTagNameNS('*', 'sldId').length;
    return slides === 1 ? '1 slide' : slides + ' slides';
  }
  return Array.from(doc.getElementsByTagNameNS('*', 'p'), (paragraph) =>
    Array.from(paragraph.getElementsByTagNameNS('*', 't'), (run) => run.textContent).join('')
  ).join('\n').slice(0, 200000);
}
