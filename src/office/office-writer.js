import { draftDigest, draftNamespace, draftPart } from './draft-metadata.js';

const packageNs = 'http://schemas.openxmlformats.org/package/2006';
const officeNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const wordNs = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const typePrefix = 'application/vnd.openxmlformats-officedocument.';
const encoder = new TextEncoder();

function xml(value) {
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu, '')
    .replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);
}

function relationships(type, target) {
  return `<Relationships xmlns="${packageNs}/relationships"><Relationship Id="rId1" Type="${officeNs}/${type}" Target="${target}"/></Relationships>`;
}

function wordRuns(node, styles = {}) {
  if (node.nodeType === 3) {
    const properties = Object.values(styles).join('');
    return `<w:r>${properties ? '<w:rPr>' + properties + '</w:rPr>' : ''}<w:t xml:space="preserve">${xml(node.textContent)}</w:t></w:r>`;
  }
  if (node.nodeType !== 1) return '';
  if (node.tagName === 'BR') return '<w:r><w:br/></w:r>';
  const next = { ...styles };
  if (['B', 'STRONG'].includes(node.tagName) || ['bold', '700'].includes(node.style.fontWeight)) next.bold = '<w:b/>';
  if (['I', 'EM'].includes(node.tagName) || node.style.fontStyle === 'italic') next.italic = '<w:i/>';
  if (node.tagName === 'U' || node.style.textDecorationLine.includes('underline')) next.underline = '<w:u w:val="single"/>';
  if (['S', 'STRIKE', 'DEL'].includes(node.tagName) || node.style.textDecorationLine.includes('line-through')) next.strike = '<w:strike/>';
  return Array.from(node.childNodes, (child) => wordRuns(child, next)).join('');
}

function wordBlocks(nodes) {
  const output = [];
  let inline = '';
  const flush = () => {
    if (inline) output.push(`<w:p>${inline}</w:p>`);
    inline = '';
  };
  for (const node of nodes) {
    if (node.tagName === 'TABLE') {
      flush();
      const rows = Array.from(node.rows, (row) => `<w:tr>${Array.from(row.cells, (cell) =>
        `<w:tc>${wordBlocks(cell.childNodes) || '<w:p/>'}</w:tc>`).join('')}</w:tr>`).join('');
      if (rows) output.push(`<w:tbl><w:tblPr/><w:tblGrid/>${rows}</w:tbl>`);
    } else if (['DIV', 'SECTION', 'UL', 'OL', 'BLOCKQUOTE'].includes(node.tagName)) {
      flush();
      output.push(wordBlocks(node.childNodes) || '<w:p/>');
    } else if (/^(P|LI|H[1-6])$/.test(node.tagName || '')) {
      flush();
      output.push(`<w:p>${wordRuns(node, /^H[1-6]$/.test(node.tagName) ? { bold: '<w:b/>' } : {})}</w:p>`);
    } else {
      inline += wordRuns(node);
    }
  }
  flush();
  return output.join('');
}

function wordDocument(content) {
  const template = document.createElement('template');
  template.innerHTML = content;
  if (template.content.querySelector('img, svg, canvas, video, audio, object, iframe')) {
    throw new Error('Saving DOCX with embedded media or shapes is unavailable.');
  }
  return `<w:document xmlns:w="${wordNs}"><w:body>${wordBlocks(template.content.childNodes) || '<w:p/>'}</w:body></w:document>`;
}

function worksheet(state) {
  const rows = new Map();
  for (const [address, raw] of Object.entries(state?.cells || {}).sort(([a], [b]) => a.localeCompare(b))) {
    if (!/^[A-Z][1-9]\d*$/.test(address) || raw === '') continue;
    const row = Number(address.slice(1));
    if (!rows.has(row)) rows.set(row, []);
    let value;
    if (typeof raw === 'string' && raw.startsWith('=') && raw.length > 1) {
      value = `<c r="${address}"><f>${xml(raw.slice(1))}</f></c>`;
    } else if (Number.isFinite(raw) || (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(raw) && Number.isFinite(Number(raw)))) {
      value = `<c r="${address}"><v>${xml(raw)}</v></c>`;
    } else {
      value = `<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${xml(raw)}</t></is></c>`;
    }
    rows.get(row).push(value);
  }
  return `<worksheet xmlns="${sheetNs}"><sheetData>${[...rows].sort(([a], [b]) => a - b)
    .map(([row, cells]) => `<row r="${row}">${cells.join('')}</row>`).join('')}</sheetData></worksheet>`;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  return crc;
});

function header(size, signature) {
  const bytes = new Uint8Array(size);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, signature, true);
  return { bytes, view };
}

function zip(parts) {
  const records = [];
  const directory = [];
  let offset = 0;
  for (const [name, content] of Object.entries(parts)) {
    const filename = encoder.encode(name);
    const data = encoder.encode(content);
    if (data.length > 8 * 1024 * 1024) throw new Error('The document is too large for Office export.');
    let crc = 0xffffffff;
    for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    const local = header(30, 0x04034b50);
    const central = header(46, 0x02014b50);
    local.view.setUint16(4, 20, true);
    central.view.setUint16(4, 20, true);
    central.view.setUint16(6, 20, true);
    for (const [record, base] of [[local, 14], [central, 16]]) {
      record.view.setUint16(base - 2, 33, true); // ZIP epoch, January 1, 1980
      record.view.setUint32(base, crc ^ 0xffffffff, true);
      record.view.setUint32(base + 4, data.length, true);
      record.view.setUint32(base + 8, data.length, true);
      record.view.setUint16(base + 12, filename.length, true);
    }
    central.view.setUint32(42, offset, true);
    records.push(local.bytes, filename, data);
    directory.push(central.bytes, filename);
    offset += local.bytes.length + filename.length + data.length;
  }
  const end = header(22, 0x06054b50);
  end.view.setUint16(8, directory.length / 2, true);
  end.view.setUint16(10, directory.length / 2, true);
  end.view.setUint32(12, directory.reduce((size, bytes) => size + bytes.length, 0), true);
  end.view.setUint32(16, offset, true);
  return new Blob([...records, ...directory, end.bytes]);
}

export async function writeOfficeDocument(doc) {
  const isWord = doc.type === 'docx';
  const main = isWord ? 'word/document.xml' : 'xl/workbook.xml';
  const contentType = isWord ? 'wordprocessingml.document' : 'spreadsheetml.sheet';
  const sheetPath = 'xl/worksheets/sheet1.xml';
  const override = (path, type) => `<Override PartName="/${path}" ContentType="${typePrefix}${type}+xml"/>`;
  const parts = {
    '[Content_Types].xml': `<Types xmlns="${packageNs}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>${override(main, contentType + '.main')}${isWord ? '' : override(sheetPath, 'spreadsheetml.worksheet')}</Types>`,
    '_rels/.rels': relationships('officeDocument', main)
  };
  if (isWord) {
    parts[main] = wordDocument(doc.content);
  } else {
    parts[main] = `<workbook xmlns="${sheetNs}" xmlns:r="${officeNs}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    parts['xl/_rels/workbook.xml.rels'] = relationships('worksheet', 'worksheets/sheet1.xml');
    parts[sheetPath] = worksheet(doc.sheetState);
  }
  parts['[Content_Types].xml'] = parts['[Content_Types].xml'].replace('</Types>',
    '<Override PartName="/' + draftPart + '" ContentType="application/xml"/></Types>');
  const digest = await draftDigest(parts);
  const draft = isWord ? { content: doc.content } : { sheetState: doc.sheetState };
  parts[draftPart] = `<draft xmlns="${draftNamespace}" digest="${digest}">${xml(JSON.stringify(draft))}</draft>`;
  return new Uint8Array(await zip(parts).arrayBuffer());
}
