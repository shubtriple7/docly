export async function buildReviewPacket(bytes, findings, title) {
  const { PDFDocument, PDFName, StandardFonts, rgb } = window.PDFLib;
  const source = await PDFDocument.load(bytes);
  const selected = findings.filter((item) => Number.isInteger(item.pageNum) &&
    item.pageNum > 0 && item.pageNum <= source.getPageCount());
  if (!selected.length) throw new Error('Select at least one finding for the packet.');
  if (selected.length > 250) throw new Error('Select up to 250 findings per packet.');
  const packet = await PDFDocument.create();
  let font = await packet.embedFont(StandardFonts.Helvetica);
  let bold = await packet.embedFont(StandardFonts.HelveticaBold);
  let characters = new Set(font.getCharacterSet());
  const sourceText = [title, ...selected.flatMap((item) => [item.text, item.note])].filter(Boolean).join(' ');
  if (window.fontkit && [...sourceText].some((char) => !/\s/u.test(char) && !characters.has(char.codePointAt(0)))) {
    try {
      packet.registerFontkit(window.fontkit);
      const load = async (name) => {
        const response = await fetch('./assets/fonts/' + name);
        if (!response.ok) throw new Error('Review packet font unavailable.');
        return packet.embedFont(await response.arrayBuffer(), { subset: true });
      };
      [font, bold] = await Promise.all([load('Carlito-Regular.ttf'), load('Carlito-Bold.ttf')]);
      characters = new Set(font.getCharacterSet());
    } catch {
      // Keep the PDF standard fonts if the local font could not be loaded.
    }
  }
  const clean = (value) => [...String(value || '').replace(/\s+/g, ' ').trim()]
    .map((char) => characters.has(char.codePointAt(0)) ? char : '?').join('');
  const titleText = clean(title).slice(0, 110) || 'PDF review packet';
  packet.setTitle(titleText);
  const sourcePages = [...new Set(selected.map((item) => item.pageNum))].sort((a, b) => a - b);
  const copies = await packet.copyPages(source, sourcePages.map((page) => page - 1));
  const destinations = new Map(sourcePages.map((page, index) => [page, copies[index].ref]));
  const accent = rgb(0.11, 0.34, 0.24);
  let cover;
  let y;
  const lines = (value, typeface, size) => {
    const result = [];
    let line = '';
    for (const char of clean(value)) {
      if (line && typeface.widthOfTextAtSize(line + char, size) > 510) {
        const split = line.lastIndexOf(' ');
        result.push(split > 0 ? line.slice(0, split) : line);
        line = split > 0 ? line.slice(split + 1) : '';
      }
      line += char;
    }
    if (line) result.push(line);
    return result;
  };
  const newCover = () => {
    cover = packet.addPage([612, 792]);
    y = 738;
    for (const line of lines(titleText, bold, 22)) {
      cover.drawText(line, { x: 50, y, size: 22, font: bold, color: accent });
      y -= 27;
    }
    cover.drawText(selected.length + ' findings across ' + sourcePages.length + ' source pages', {
      x: 50, y, size: 10, font
    });
    y -= 30;
  };
  newCover();
  for (const item of selected) {
    if (y < 100) newCover();
    const heading = 'Source page ' + item.pageNum;
    cover.drawText(heading, { x: 50, y, size: 12, font: bold, color: accent });
    const link = packet.context.register(packet.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [47, y - 3, 165, y + 13], Border: [0, 0, 0],
      Dest: [destinations.get(item.pageNum), PDFName.of('Fit')]
    }));
    cover.node.addAnnot(link);
    y -= 19;
    const body = [item.text, item.note].filter(Boolean).join(' — ');
    for (const line of lines(body.slice(0, 5000), font, 11)) {
      if (y < 55) newCover();
      cover.drawText(line, { x: 50, y, size: 11, font });
      y -= 15;
    }
    y -= 14;
  }
  for (const copy of copies) packet.addPage(copy);
  return packet.save();
}
