const path = require('node:path');
const fs = require('node:fs');
const { PDFDocument, StandardFonts, degrees, rgb } = require('pdf-lib');

const names = {
  dark: 'Computer_Networks_5Marks_SimpleEnglish_DarkMode.pdf',
  serif: 'Computer Networks Revision Notes for Repeated Questions.pdf'
};

async function fixtureBytes(kind) {
  const override = process.env.DOCLY_TEST_FIXTURE_DIR;
  if (override) return new Uint8Array(fs.readFileSync(path.join(override, names[kind])));

  const pdf = await PDFDocument.create();
  const dark = kind === 'dark';
  const regular = await pdf.embedFont(dark ? StandardFonts.Helvetica : StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(dark ? StandardFonts.HelveticaBold : StandardFonts.TimesRomanBold);
  const color = dark ? rgb(230/255, 237/255, 243/255) : rgb(0.1, 0.1, 0.1);

  for (let number = 1; number <= (dark ? 17 : 11); number++) {
    const page = pdf.addPage([595.28, 841.89]);
    if (dark) page.drawRectangle({ x: 0, y: 0, width: page.getWidth(), height: page.getHeight(), color: rgb(13/255, 17/255, 23/255) });
    const text = (value, y, size = 12, font = regular) => page.drawText(value, { x: 48, y, size, font, color });
    if (number === 1 && dark) {
      text('Computer Networks', 780, 24, bold);
      text('5-Mark Questions and Answers - Unit 4: Transport Layer | Unit 5: Application Layer', 750, 11);
      text('49 questions covering every topic in the transport and application layers', 721);
      text('written to get the full 5 marks', 707);
      text('UNIT 4 - TRANSPORT LAYER', 656, 16, bold);
      text('Q1. Explain the services provided by the Transport Layer. [5 Marks]', 621, 12, bold);
      page.drawText('• Segmentation / reassembly', { x: 50, y: 590, size: 12, font: bold, color });
      page.drawText('The transport layer groups bytes for delivery.', { x: 50, y: 571, size: 12, font: regular, color });
      page.drawText('Sequence numbers', { x: 360, y: 540, size: 12, font: bold, color });
      page.drawText('Flow control', { x: 362, y: 515, size: 12, font: regular, color });
      page.drawText('Rotated label', { x: 540, y: 380, size: 12, font: regular, color, rotate: degrees(90) });
    } else if (number === 1) {
      text('Computer Networks: Revision Notes for', 780, 24, bold);
      text('Repeated Questions', 749, 24, bold);
      text('Built from 7 past papers (mid-sems Apr 2024 and Mar 2025, end-sems 2023, 2024 and', 704, 12);
      text('2026, make-up Aug 2024)', 690, 12);
      text('These papers cover the transport and application layers.', 648);
    } else {
      text('Computer Networks practice paper ' + number, 780, 20, bold);
      text('Compare the behaviors of two transport protocols.', 720);
    }
    text('Page ' + number, 25, 9);
  }
  return pdf.save();
}

module.exports = { fixtureBytes };
