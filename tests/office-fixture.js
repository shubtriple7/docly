const { crc32, deflateRawSync } = require('node:zlib');

module.exports = function makeOfficeFixture(format) {
  const packageRelationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const content = {
    docx: ['word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Round trip content</w:t></w:r></w:p></w:body></w:document>', 'wordprocessingml.document'],
    xlsx: ['xl/workbook.xml', '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Round trip content" sheetId="1" r:id="rId1"/></sheets></workbook>', 'spreadsheetml.sheet'],
    pptx: ['ppt/presentation.xml', '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst><p:sldSz cx="9144000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>', 'presentationml.presentation']
  }[format];
  const parts = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/' + content[0] + '" ContentType="application/vnd.openxmlformats-officedocument.' + content[2] + '.main+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="' + content[0] + '"/></Relationships>',
    [content[0]]: content[1]
  };
  function addRelated(relationshipsPath, relativePath, filePath, type, xml) {
    parts[relationshipsPath] = '<Relationships xmlns="' + packageRelationships + '"><Relationship Id="rId1" Type="' +
      officeRelationships + '/' + type + '" Target="' + relativePath + '"/></Relationships>';
    parts[filePath] = xml;
    const override = '<Override PartName="/' + filePath +
      '" ContentType="application/vnd.openxmlformats-officedocument.' +
      (type === 'worksheet' ? 'spreadsheetml.worksheet' : 'presentationml.slide') + '+xml"/>';
    parts['[Content_Types].xml'] = parts['[Content_Types].xml'].replace('</Types>', override + '</Types>');
  }
  if (format === 'xlsx') {
    addRelated('xl/_rels/workbook.xml.rels', 'worksheets/sheet1.xml', 'xl/worksheets/sheet1.xml', 'worksheet',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>42</v></c></row></sheetData></worksheet>');
  }
  if (format === 'pptx') {
    addRelated('ppt/_rels/presentation.xml.rels', 'slides/slide1.xml', 'ppt/slides/slide1.xml', 'slide',
      '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sld>');
  }
  const entries = [];
  const directory = [];
  let offset = 0;
  for (const [name, xml] of Object.entries(parts)) {
    const filename = Buffer.from(name);
    const data = Buffer.from(xml);
    const compressed = deflateRawSync(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    entries.push(local, filename, compressed);
    directory.push(central, filename);
    offset += local.length + filename.length + compressed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(directory.length / 2, 8);
  end.writeUInt16LE(directory.length / 2, 10);
  end.writeUInt32LE(directory.reduce((total, entry) => total + entry.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...entries, ...directory, end]);
};
